package contentclient

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math/rand"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"
)

type PerqzContentClient struct {
	contentKey string
	baseURL    string
	httpClient *http.Client
	MaxRetries int
	BaseDelay  time.Duration
	MaxDelay   time.Duration
	Sleep      func(time.Duration)
}

func NewPerqzContentClient(contentKey, baseURL string, httpClient *http.Client) *PerqzContentClient {
	if strings.TrimSpace(baseURL) == "" {
		baseURL = "https://perqz.in"
	}
	if httpClient == nil {
		httpClient = &http.Client{Timeout: 15 * time.Second}
	}
	return &PerqzContentClient{
		contentKey: contentKey,
		baseURL:    strings.TrimRight(baseURL, "/"),
		httpClient: httpClient,
		MaxRetries: 3,
		BaseDelay:  250 * time.Millisecond,
		MaxDelay:   5000 * time.Millisecond,
		Sleep:      time.Sleep,
	}
}

func BuildCollectionQuery(opts CollectionQueryOptions) string {
	v := url.Values{}
	if opts.Locale != "" {
		v.Set("locale", opts.Locale)
	}
	if len(opts.Populate) > 0 {
		v.Set("populate", strings.Join(opts.Populate, ","))
	}
	if len(opts.Fields) > 0 {
		v.Set("fields", strings.Join(opts.Fields, ","))
	}
	if opts.Sort != "" {
		v.Set("sort", opts.Sort)
	}
	if opts.Page > 0 {
		v.Set("page", strconv.Itoa(opts.Page))
	}
	if opts.PageSize > 0 {
		v.Set("pageSize", strconv.Itoa(opts.PageSize))
	}
	if opts.PaginationPage > 0 {
		v.Set("pagination[page]", strconv.Itoa(opts.PaginationPage))
	}
	if opts.PaginationPageSize > 0 {
		v.Set("pagination[pageSize]", strconv.Itoa(opts.PaginationPageSize))
	}
	if len(opts.Filters) > 0 {
		fields := make([]string, 0, len(opts.Filters))
		for k := range opts.Filters {
			fields = append(fields, k)
		}
		sort.Strings(fields)
		for _, field := range fields {
			ops := opts.Filters[field]
			opKeys := make([]string, 0, len(ops))
			for op := range ops {
				opKeys = append(opKeys, op)
			}
			sort.Strings(opKeys)
			for _, op := range opKeys {
				v.Set(fmt.Sprintf("filters[%s][%s]", field, op), ops[op])
			}
		}
	}
	encoded := v.Encode()
	if encoded == "" {
		return ""
	}
	return "?" + encoded
}

func isRetryableStatus(status int) bool {
	return status == http.StatusTooManyRequests || (status >= 500 && status <= 599)
}

func computeBackoff(attempt int, baseDelay, maxDelay time.Duration) time.Duration {
	if baseDelay <= 0 || maxDelay <= 0 {
		return 0
	}
	capDelay := baseDelay << uint(attempt)
	if capDelay <= 0 || capDelay > maxDelay {
		capDelay = maxDelay
	}
	jitter := 0.5 + rand.Float64()*0.5
	return time.Duration(float64(capDelay) * jitter)
}

func (c *PerqzContentClient) getJSON(ctx context.Context, path string, out any) error {
	maxRetries := c.MaxRetries
	if maxRetries < 0 {
		maxRetries = 0
	}
	sleepFn := c.Sleep
	if sleepFn == nil {
		sleepFn = time.Sleep
	}

	for attempt := 0; attempt <= maxRetries; attempt++ {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.baseURL+path, nil)
		if err != nil {
			return err
		}
		req.Header.Set("Authorization", "Bearer "+c.contentKey)
		req.Header.Set("Accept", "application/json")

		resp, err := c.httpClient.Do(req)
		if err != nil {
			return err
		}
		raw, readErr := io.ReadAll(io.LimitReader(resp.Body, 4*1024*1024))
		resp.Body.Close()
		if readErr != nil {
			return readErr
		}
		if resp.StatusCode >= 200 && resp.StatusCode < 300 {
			return json.Unmarshal(raw, out)
		}
		if isRetryableStatus(resp.StatusCode) && attempt < maxRetries {
			delay := computeBackoff(attempt, c.BaseDelay, c.MaxDelay)
			if delay > 0 {
				sleepFn(delay)
			}
			continue
		}
		var env ErrorEnvelope
		_ = json.Unmarshal(raw, &env)
		code := env.Error.Code
		if code == "" {
			code = "http_error"
		}
		msg := env.Error.Message
		if msg == "" {
			msg = fmt.Sprintf("HTTP %d", resp.StatusCode)
		}
		return &ContentApiError{Status: resp.StatusCode, Code: code, Message: msg}
	}
	return &ContentApiError{Status: 500, Code: "retry_exhausted", Message: "Retry loop exhausted"}
}

func localeQuery(locale string) string {
	if locale == "" {
		return ""
	}
	return "?locale=" + url.QueryEscape(locale)
}

func (c *PerqzContentClient) ListCollections(ctx context.Context) (CollectionsListResponse, error) {
	var out CollectionsListResponse
	err := c.getJSON(ctx, "/api/content/v1/collections", &out)
	return out, err
}

func (c *PerqzContentClient) GetCollection(ctx context.Context, slug string, opts CollectionQueryOptions) (CollectionResponse, error) {
	var out CollectionResponse
	path := "/api/content/v1/collections/" + url.PathEscape(slug) + BuildCollectionQuery(opts)
	err := c.getJSON(ctx, path, &out)
	return out, err
}

type CollectionIterator struct {
	client      *PerqzContentClient
	ctx         context.Context
	slug        string
	opts        CollectionQueryOptions
	page        int
	started     bool
	noMorePages bool
	buf         []ContentEntry
	idx         int
	current     ContentEntry
	err         error
}

func (c *PerqzContentClient) IterCollection(ctx context.Context, slug string, opts CollectionQueryOptions) *CollectionIterator {
	startPage := opts.Page
	if startPage <= 0 {
		startPage = 1
	}
	return &CollectionIterator{
		client: c,
		ctx:    ctx,
		slug:   slug,
		opts:   opts,
		page:   startPage,
		idx:    -1,
	}
}

func (it *CollectionIterator) Next() bool {
	if it.err != nil {
		return false
	}
	it.idx++
	if it.started && it.idx < len(it.buf) {
		it.current = it.buf[it.idx]
		return true
	}
	if it.noMorePages {
		return false
	}
	pageOpts := it.opts
	pageOpts.Page = it.page
	res, err := it.client.GetCollection(it.ctx, it.slug, pageOpts)
	if err != nil {
		it.err = err
		it.noMorePages = true
		return false
	}
	it.started = true
	it.buf = res.Entries
	it.idx = 0
	if res.Pagination == nil || res.Pagination.Page >= res.Pagination.PageCount || len(res.Entries) == 0 {
		it.noMorePages = true
	} else {
		it.page++
	}
	if len(it.buf) == 0 {
		it.noMorePages = true
		return false
	}
	it.current = it.buf[0]
	return true
}

func (it *CollectionIterator) Entry() ContentEntry {
	return it.current
}

func (it *CollectionIterator) Err() error {
	return it.err
}

func (c *PerqzContentClient) GetBusiness(ctx context.Context) (map[string]any, error) {
	var out map[string]any
	err := c.getJSON(ctx, "/api/content/v1/business", &out)
	return out, err
}

func (c *PerqzContentClient) ListItems(ctx context.Context, locale string) (map[string]any, error) {
	var out map[string]any
	err := c.getJSON(ctx, "/api/content/v1/items"+localeQuery(locale), &out)
	return out, err
}

func (c *PerqzContentClient) ListOffers(ctx context.Context, locale string) (map[string]any, error) {
	var out map[string]any
	err := c.getJSON(ctx, "/api/content/v1/offers"+localeQuery(locale), &out)
	return out, err
}

func (c *PerqzContentClient) ListListings(ctx context.Context, locale string) (map[string]any, error) {
	var out map[string]any
	err := c.getJSON(ctx, "/api/content/v1/listings"+localeQuery(locale), &out)
	return out, err
}

func (c *PerqzContentClient) ListPages(ctx context.Context, locale string) (map[string]any, error) {
	var out map[string]any
	err := c.getJSON(ctx, "/api/content/v1/pages"+localeQuery(locale), &out)
	return out, err
}

func (c *PerqzContentClient) GetPage(ctx context.Context, slug, locale string) (map[string]any, error) {
	var out map[string]any
	err := c.getJSON(ctx, "/api/content/v1/pages/"+url.PathEscape(slug)+localeQuery(locale), &out)
	return out, err
}

func (c *PerqzContentClient) GetMedia(ctx context.Context, id string, opts MediaQueryOptions) (map[string]any, error) {
	v := url.Values{}
	if opts.W > 0 {
		v.Set("w", strconv.Itoa(opts.W))
	}
	if opts.H > 0 {
		v.Set("h", strconv.Itoa(opts.H))
	}
	if opts.Q > 0 {
		v.Set("q", strconv.Itoa(opts.Q))
	}
	if opts.Resize != "" {
		v.Set("resize", opts.Resize)
	}
	if opts.Format != "" {
		v.Set("format", opts.Format)
	}
	qs := v.Encode()
	if qs != "" {
		qs = "?" + qs
	}
	var out map[string]any
	err := c.getJSON(ctx, "/api/content/v1/media/"+url.PathEscape(id)+qs, &out)
	return out, err
}
