package contentclient

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

type conformanceVectors struct {
	QueryVectors []struct {
		Name  string `json:"name"`
		Slug  string `json:"slug"`
		Input struct {
			Locale   string                       `json:"locale"`
			Populate []string                     `json:"populate"`
			Fields   []string                     `json:"fields"`
			Sort     string                       `json:"sort"`
			Page     int                          `json:"page"`
			PageSize int                          `json:"pageSize"`
			Filters  map[string]map[string]string `json:"filters"`
		} `json:"input"`
		ExpectedPath        string            `json:"expectedPath"`
		ExpectedQueryParams map[string]string `json:"expectedQueryParams"`
	} `json:"queryVectors"`
	CollectionVector struct {
		Slug     string          `json:"slug"`
		Status   int             `json:"status"`
		Body     json.RawMessage `json:"body"`
		Expected struct {
			Locale     string `json:"locale"`
			EntryCount int    `json:"entryCount"`
			FirstSlug  string `json:"firstSlug"`
			Total      int    `json:"total"`
		} `json:"expected"`
	} `json:"collectionVector"`
	ErrorVectors []struct {
		Name     string          `json:"name"`
		Slug     string          `json:"slug"`
		Status   int             `json:"status"`
		Body     json.RawMessage `json:"body"`
		Expected struct {
			Status  int    `json:"status"`
			Code    string `json:"code"`
			Message string `json:"message"`
		} `json:"expected"`
	} `json:"errorVectors"`
}

func TestSDKConformanceVectors(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "conformance", "vectors.json"))
	if err != nil {
		t.Fatal(err)
	}
	var vectors conformanceVectors
	if err := json.Unmarshal(raw, &vectors); err != nil {
		t.Fatal(err)
	}

	ctx := context.Background()

	for _, qv := range vectors.QueryVectors {
		var seenPath string
		var seenQuery map[string][]string
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			seenPath = r.URL.Path
			seenQuery = r.URL.Query()
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write(vectors.CollectionVector.Body)
		}))
		client := NewPerqzContentClient("pzc_conformance_key", srv.URL, srv.Client())
		_, err := client.GetCollection(ctx, qv.Slug, CollectionQueryOptions{
			Locale:   qv.Input.Locale,
			Populate: qv.Input.Populate,
			Fields:   qv.Input.Fields,
			Sort:     qv.Input.Sort,
			Page:     qv.Input.Page,
			PageSize: qv.Input.PageSize,
			Filters:  qv.Input.Filters,
		})
		srv.Close()
		if err != nil {
			t.Fatalf("%s: unexpected error: %v", qv.Name, err)
		}
		if seenPath != qv.ExpectedPath {
			t.Fatalf("%s: expected path %q, got %q", qv.Name, qv.ExpectedPath, seenPath)
		}
		for k, v := range qv.ExpectedQueryParams {
			got := seenQuery[k]
			if len(got) != 1 || got[0] != v {
				t.Fatalf("%s: query param %q expected %q, got %v", qv.Name, k, v, got)
			}
		}
	}

	cv := vectors.CollectionVector
	colSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(cv.Status)
		_, _ = w.Write(cv.Body)
	}))
	colClient := NewPerqzContentClient("pzc_conformance_key", colSrv.URL, colSrv.Client())
	col, err := colClient.GetCollection(ctx, cv.Slug, CollectionQueryOptions{})
	colSrv.Close()
	if err != nil {
		t.Fatal(err)
	}
	if col.Locale != cv.Expected.Locale || len(col.Entries) != cv.Expected.EntryCount || col.Entries[0].Slug != cv.Expected.FirstSlug || col.Pagination == nil || col.Pagination.Total != cv.Expected.Total {
		t.Fatalf("collection conformance mismatch: %+v", col)
	}

	for _, ev := range vectors.ErrorVectors {
		errSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(ev.Status)
			_, _ = w.Write(ev.Body)
		}))
		errClient := NewPerqzContentClient("pzc_conformance_key", errSrv.URL, errSrv.Client())
		_, err := errClient.GetCollection(ctx, ev.Slug, CollectionQueryOptions{})
		errSrv.Close()
		var apiErr *ContentApiError
		if !errors.As(err, &apiErr) || apiErr.Status != ev.Expected.Status || apiErr.Code != ev.Expected.Code || apiErr.Message != ev.Expected.Message {
			t.Fatalf("%s: expected %+v, got %v", ev.Name, ev.Expected, err)
		}
	}
}
