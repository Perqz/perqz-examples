package main

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"testing"
	"time"
)

func signForTest(secret string, t int64, rawBody []byte) string {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(strconv.FormatInt(t, 10) + "."))
	mac.Write(rawBody)
	return "t=" + strconv.FormatInt(t, 10) + ",v1=" + hex.EncodeToString(mac.Sum(nil))
}

func TestReceiverHMAC(t *testing.T) {
	// standards-ok: secret-pattern synthetic test-only HMAC fixture
	secret := "whsec_test_content_fn_go_123"
	var delivered int
	srv := httptest.NewServer(NewReceiverHandler(secret, func(_ string, _ string, _ ContentPayload) {
		delivered++
	}))
	defer srv.Close()

	now := time.Now().Unix()
	rawBody := []byte("{\n  \"id\": \"11111111-1111-4111-8111-111111111111\",\n  \"event\": \"entry.published\",\n  \"created\": \"2026-12-16T00:00:00.000Z\",\n  \"data\": {\n    \"businessCode\": \"acme\",\n    \"collection\": \"blog-posts\",\n    \"entrySlug\": \"hello-world\",\n    \"entryId\": \"ent_123\",\n    \"status\": \"published\",\n    \"at\": \"2026-12-16T00:00:00.000Z\"\n  }\n}")

	// 1. Valid signature
	req, _ := http.NewRequest(http.MethodPost, srv.URL, bytes.NewReader(rawBody))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "Perqz-Content-Functions/1.0")
	req.Header.Set("X-Perqz-Event", "entry.published")
	req.Header.Set("X-Perqz-Delivery", "11111111-1111-4111-8111-111111111111")
	req.Header.Set("X-Perqz-Signature", signForTest(secret, now, rawBody))

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusOK || delivered != 1 {
		t.Fatalf("expected 200 and 1 delivery, got status=%d delivered=%d", resp.StatusCode, delivered)
	}

	// 2. Re-stringified compact JSON body fails signature_mismatch
	var compactBuf bytes.Buffer
	_ = json.Compact(&compactBuf, rawBody)
	reqBad, _ := http.NewRequest(http.MethodPost, srv.URL, &compactBuf)
	reqBad.Header.Set("X-Perqz-Signature", signForTest(secret, now, rawBody))
	respBad, err := http.DefaultClient.Do(reqBad)
	if err != nil {
		t.Fatal(err)
	}
	respBad.Body.Close()
	if respBad.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 on raw-body mismatch, got %d", respBad.StatusCode)
	}

	// 3. Stale timestamp (> 300s) fails
	reqStale, _ := http.NewRequest(http.MethodPost, srv.URL, bytes.NewReader(rawBody))
	reqStale.Header.Set("X-Perqz-Signature", signForTest(secret, now-301, rawBody))
	respStale, err := http.DefaultClient.Do(reqStale)
	if err != nil {
		t.Fatal(err)
	}
	respStale.Body.Close()
	if respStale.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 on stale timestamp, got %d", respStale.StatusCode)
	}
}

func TestGoldenVectorsFixture(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "fixtures", "vectors.json"))
	if err != nil {
		t.Fatal(err)
	}
	var fixture struct {
		ToleranceSeconds int64  `json:"toleranceSeconds"`
		HmacKey          string `json:"hmacKey"`
		Vectors          []struct {
			Name           string            `json:"name"`
			ExpectedOk     bool              `json:"expectedOk"`
			ExpectedReason *string           `json:"expectedReason"`
			NowSeconds     int64             `json:"nowSeconds"`
			Headers        map[string]string `json:"headers"`
			RawBody        string            `json:"rawBody"`
		} `json:"vectors"`
	}
	if err := json.Unmarshal(raw, &fixture); err != nil {
		t.Fatal(err)
	}
	for _, v := range fixture.Vectors {
		res := VerifyContentSignature(
			fixture.HmacKey,
			v.Headers["X-Perqz-Signature"],
			[]byte(v.RawBody),
			v.NowSeconds,
			fixture.ToleranceSeconds,
		)
		if res.Ok != v.ExpectedOk {
			t.Fatalf("%s: expected ok=%v, got %v", v.Name, v.ExpectedOk, res.Ok)
		}
		wantReason := ""
		if v.ExpectedReason != nil {
			wantReason = *v.ExpectedReason
		}
		if res.Reason != wantReason {
			t.Fatalf("%s: expected reason=%q, got %q", v.Name, wantReason, res.Reason)
		}
	}
}
