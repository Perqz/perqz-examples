package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"regexp"
	"strconv"
	"strings"
	"time"
)

var signatureRe = regexp.MustCompile(`^t=(\d+),v1=([0-9a-f]{64})$`)

const defaultToleranceSeconds int64 = 300

type VerifyResult struct {
	Ok        bool   `json:"ok"`
	Reason    string `json:"reason,omitempty"`
	Timestamp int64  `json:"timestamp,omitempty"`
}

type ContentPayload struct {
	ID      string `json:"id"`
	Event   string `json:"event"`
	Created string `json:"created"`
	Data    *struct {
		BusinessCode string `json:"businessCode"`
		Collection   string `json:"collection"`
		EntrySlug    string `json:"entrySlug"`
		EntryID      string `json:"entryId"`
		Status       string `json:"status,omitempty"`
		At           string `json:"at"`
	} `json:"data"`
}

func VerifyContentSignature(secret, header string, rawBody []byte, nowSeconds int64, toleranceSeconds int64) VerifyResult {
	if secret == "" {
		return VerifyResult{Ok: false, Reason: "missing_secret"}
	}
	if header == "" {
		return VerifyResult{Ok: false, Reason: "missing_signature"}
	}
	matches := signatureRe.FindStringSubmatch(strings.TrimSpace(header))
	if matches == nil {
		return VerifyResult{Ok: false, Reason: "invalid_signature_header"}
	}

	ts, err := strconv.ParseInt(matches[1], 10, 64)
	if err != nil {
		return VerifyResult{Ok: false, Reason: "invalid_signature_header"}
	}
	diff := nowSeconds - ts
	if diff < 0 {
		diff = -diff
	}
	if diff > toleranceSeconds {
		return VerifyResult{Ok: false, Reason: "timestamp_out_of_tolerance"}
	}

	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(strconv.FormatInt(ts, 10) + "."))
	mac.Write(rawBody)
	expectedHex := hex.EncodeToString(mac.Sum(nil))

	if subtle.ConstantTimeCompare([]byte(expectedHex), []byte(matches[2])) != 1 {
		return VerifyResult{Ok: false, Reason: "signature_mismatch"}
	}
	return VerifyResult{Ok: true, Timestamp: ts}
}

func ValidateContentPayload(rawBody []byte) (ContentPayload, bool) {
	var p ContentPayload
	if err := json.Unmarshal(rawBody, &p); err != nil {
		return p, false
	}
	if p.ID == "" || p.Event == "" || p.Created == "" || p.Data == nil {
		return p, false
	}
	if p.Data.BusinessCode == "" || p.Data.Collection == "" || p.Data.EntrySlug == "" || p.Data.EntryID == "" || p.Data.At == "" {
		return p, false
	}
	return p, true
}

func NowUnixSeconds() int64 {
	return time.Now().Unix()
}
