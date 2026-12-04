package main

import "testing"

func TestAccessTokenForHost(t *testing.T) {
	for _, host := range []string{"localhost", "127.0.0.1", "::1", "[::1]"} {
		token, err := accessTokenForHost(host)
		if err != nil {
			t.Fatalf("accessTokenForHost(%q): %v", host, err)
		}
		if token != "" {
			t.Errorf("accessTokenForHost(%q) returned a token for loopback", host)
		}
	}

	first, err := accessTokenForHost("0.0.0.0")
	if err != nil {
		t.Fatal(err)
	}
	second, err := accessTokenForHost("0.0.0.0")
	if err != nil {
		t.Fatal(err)
	}
	if len(first) != 64 || len(second) != 64 || first == second {
		t.Fatalf("non-loopback tokens are not random 32-byte hex values: %q, %q", first, second)
	}
}
