package main

import (
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
)

const maxBodyBytes = 1024 * 1024

func writeJSON(w http.ResponseWriter, status int, v any) {
	raw, _ := json.Marshal(v)
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_, _ = w.Write(raw)
}

func NewReceiverHandler(secret string, onEvent func(event, deliveryID string, payload ContentPayload)) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "Method not allowed"})
			return
		}
		rawBody, err := io.ReadAll(io.LimitReader(r.Body, maxBodyBytes+1))
		if err != nil || len(rawBody) > maxBodyBytes {
			writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "Payload too large"})
			return
		}

		if secret != "" {
			sigHeader := r.Header.Get("X-Perqz-Signature")
			check := VerifyContentSignature(secret, sigHeader, rawBody, NowUnixSeconds(), defaultToleranceSeconds)
			if !check.Ok {
				writeJSON(w, http.StatusUnauthorized, map[string]string{
					"error":  "Invalid signature",
					"reason": check.Reason,
				})
				return
			}
		}

		payload, ok := ValidateContentPayload(rawBody)
		if !ok {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid content-function payload shape"})
			return
		}

		event := r.Header.Get("X-Perqz-Event")
		if event == "" {
			event = payload.Event
		}
		deliveryID := r.Header.Get("X-Perqz-Delivery")
		if deliveryID == "" {
			deliveryID = payload.ID
		}
		if onEvent != nil {
			onEvent(event, deliveryID, payload)
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":         true,
			"deliveryId": deliveryID,
			"event":      event,
		})
	})
}

func runCheckCLI() {
	var req struct {
		Secret     string `json:"secret"`
		Header     string `json:"header"`
		RawBody    string `json:"rawBody"`
		NowSeconds int64  `json:"nowSeconds"`
	}
	raw, err := io.ReadAll(os.Stdin)
	if err != nil {
		log.Fatal(err)
	}
	if err := json.Unmarshal(raw, &req); err != nil {
		log.Fatal(err)
	}
	res := VerifyContentSignature(req.Secret, req.Header, []byte(req.RawBody), req.NowSeconds, defaultToleranceSeconds)
	out, _ := json.Marshal(res)
	fmt.Println(string(out))
}

func main() {
	for _, arg := range os.Args[1:] {
		if arg == "--check" {
			runCheckCLI()
			return
		}
	}

	// standards-ok: env-documented standalone example configuration documented in README.md
	port := os.Getenv("PORT")
	if port == "" {
		port = "4007"
	}
	// standards-ok: env-documented standalone example configuration documented in README.md
	secret := os.Getenv("PERQZ_WEBHOOK_SECRET")
	addr := "127.0.0.1:" + port
	log.Printf("[content-webhook-go] listening on http://%s", addr)
	log.Fatal(http.ListenAndServe(addr, NewReceiverHandler(secret, nil)))
}
