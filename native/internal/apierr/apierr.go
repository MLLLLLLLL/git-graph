// Package apierr carries an HTTP status alongside an error message.
package apierr

import "fmt"

// Error is an error that the HTTP layer can render as {"error": ...}.
type Error struct {
	Message string
	Status  int
}

func (e *Error) Error() string { return e.Message }

func New(status int, message string) *Error {
	return &Error{Message: message, Status: status}
}

func Errorf(status int, format string, args ...any) *Error {
	return &Error{Message: fmt.Sprintf(format, args...), Status: status}
}
