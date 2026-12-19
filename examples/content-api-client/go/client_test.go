package contentclient

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func loadFixture(t *testing.T) map[string]json.RawMessage {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join("..", "fixtures", "delivery-responses.json"))
	if err != nil {
		t.Fatal(err)
	}
	var out map[string]json.RawMessage
	if err := json.Unmarshal(raw, &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func TestPerqzContentClientFixtures(t *testing.T) {
	fixture := loadFixture(t)
	var seenAuth string
	var seenQueries []string

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seenAuth = r.Header.Get("Authorization")
		seenQueries = append(seenQueries, r.URL.RequestURI())
		w.Header().Set("Content-Type", "application/json")

		switch {
		case r.URL.Path == "/api/content/v1/collections/missing":
			w.WriteHeader(http.StatusNotFound)
			_, _ = w.Write(fixture["errorResponse"])
		case r.URL.Path == "/api/content/v1/collections/articles":
			_, _ = w.Write(fixture["collectionResponse"])
		case r.URL.Path == "/api/content/v1/collections":
			_, _ = w.Write(fixture["collectionsListResponse"])
		case strings.HasPrefix(r.URL.Path, "/api/content/v1/media/"):
			_, _ = w.Write(fixture["mediaResponse"])
		default:
			_, _ = w.Write([]byte(`{"version":"v1"}`))
		}
	}))
	defer srv.Close()

	client := NewPerqzContentClient("pzc_test_key", srv.URL, srv.Client())
	ctx := context.Background()

	list, err := client.ListCollections(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if seenAuth != "Bearer pzc_test_key" {
		t.Fatalf("expected Bearer auth, got %q", seenAuth)
	}
	if len(list.Collections) != 1 || list.Collections[0].Slug != "articles" {
		t.Fatalf("unexpected collections: %+v", list.Collections)
	}

	col, err := client.GetCollection(ctx, "articles", CollectionQueryOptions{
		Locale:   "ta",
		Populate: []string{"*"},
		Fields:   []string{"title", "price"},
		Sort:     "price:desc",
		Page:     1,
		PageSize: 25,
		Filters:  map[string]map[string]string{"price": {"$gte": "100"}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if col.Locale != "ta" || len(col.Entries) != 1 || col.Entries[0].Slug != "launch-notes" {
		t.Fatalf("unexpected collection response: %+v", col)
	}
	if col.Pagination == nil || col.Pagination.Total != 1 {
		t.Fatalf("expected pagination total=1, got %+v", col.Pagination)
	}

	media, err := client.GetMedia(ctx, "11111111-1111-4111-8111-111111111111", MediaQueryOptions{
		W:      800,
		Format: "webp",
	})
	if err != nil {
		t.Fatal(err)
	}
	asset, ok := media["asset"].(map[string]any)
	if !ok || asset["id"] != "11111111-1111-4111-8111-111111111111" {
		t.Fatalf("unexpected media response: %+v", media)
	}

	_, err = client.GetCollection(ctx, "missing", CollectionQueryOptions{})
	var apiErr *ContentApiError
	if !errors.As(err, &apiErr) || apiErr.Status != 404 || apiErr.Code != "unknown_collection" {
		t.Fatalf("expected 404 unknown_collection ContentApiError, got %v", err)
	}
}

func TestIterCollectionAndRetry(t *testing.T) {
	multiRaw, err := os.ReadFile(filepath.Join("..", "fixtures", "multi-page.json"))
	if err != nil {
		t.Fatal(err)
	}
	var multi map[string]json.RawMessage
	if err := json.Unmarshal(multiRaw, &multi); err != nil {
		t.Fatal(err)
	}

	var pages []string
	retryCalls := 0
	badReqCalls := 0

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/api/content/v1/collections/articles":
			p := r.URL.Query().Get("page")
			if p == "" {
				p = "1"
			}
			pages = append(pages, p)
			if p == "2" {
				_, _ = w.Write(multi["page2"])
				return
			}
			_, _ = w.Write(multi["page1"])
		case "/api/content/v1/collections/rate-limited":
			retryCalls++
			if retryCalls == 1 {
				w.WriteHeader(http.StatusTooManyRequests)
				_, _ = w.Write([]byte(`{"error":{"code":"rate_limited","message":"Slow down"}}`))
				return
			}
			_, _ = w.Write(multi["page2"])
		case "/api/content/v1/collections/bad-request":
			badReqCalls++
			w.WriteHeader(http.StatusBadRequest)
			_, _ = w.Write([]byte(`{"error":{"code":"bad_query","message":"Invalid filter"}}`))
		default:
			w.WriteHeader(http.StatusNotFound)
			_, _ = w.Write([]byte(`{"error":{"code":"not_found","message":"Not found"}}`))
		}
	}))
	defer srv.Close()

	client := NewPerqzContentClient("pzc_test_key", srv.URL, srv.Client())
	client.MaxRetries = 2
	client.BaseDelay = time.Millisecond
	client.MaxDelay = 5 * time.Millisecond
	var sleeps []time.Duration
	client.Sleep = func(d time.Duration) {
		sleeps = append(sleeps, d)
	}

	ctx := context.Background()
	it := client.IterCollection(ctx, "articles", CollectionQueryOptions{PageSize: 2})
	var slugs []string
	for it.Next() {
		slugs = append(slugs, it.Entry().Slug)
	}
	if it.Err() != nil {
		t.Fatalf("unexpected iterator error: %v", it.Err())
	}
	if len(slugs) != 3 || slugs[0] != "first-post" || slugs[1] != "second-post" || slugs[2] != "third-post" {
		t.Fatalf("unexpected slugs: %+v", slugs)
	}
	if len(pages) != 2 || pages[0] != "1" || pages[1] != "2" {
		t.Fatalf("unexpected pages: %+v", pages)
	}

	recovered, err := client.GetCollection(ctx, "rate-limited", CollectionQueryOptions{})
	if err != nil {
		t.Fatalf("expected 429 retry to succeed, got %v", err)
	}
	if len(recovered.Entries) != 1 || recovered.Entries[0].Slug != "third-post" {
		t.Fatalf("unexpected recovered response: %+v", recovered)
	}
	if retryCalls != 2 || len(sleeps) != 1 {
		t.Fatalf("expected retryCalls=2 and sleeps=1, got retryCalls=%d sleeps=%d", retryCalls, len(sleeps))
	}

	_, err = client.GetCollection(ctx, "bad-request", CollectionQueryOptions{})
	var apiErr *ContentApiError
	if !errors.As(err, &apiErr) || apiErr.Status != 400 || apiErr.Code != "bad_query" {
		t.Fatalf("expected 400 bad_query ContentApiError, got %v", err)
	}
	if badReqCalls != 1 {
		t.Fatalf("expected 400 not to retry (badReqCalls=1), got %d", badReqCalls)
	}
}
