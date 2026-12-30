package com.anandham.foodmonitor.exception;

import org.springframework.http.HttpStatus;

public class OcrServiceException extends RuntimeException {

    private final HttpStatus status;

    public OcrServiceException(HttpStatus status, String message) {
        super(message);
        this.status = status;
    }

    public OcrServiceException(HttpStatus status, String message, Throwable cause) {
        super(message, cause);
        this.status = status;
    }

    public HttpStatus getStatus() {
        return status;
    }
}
