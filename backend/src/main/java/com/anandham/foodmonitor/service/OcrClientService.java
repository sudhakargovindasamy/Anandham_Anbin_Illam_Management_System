package com.anandham.foodmonitor.service;

import com.anandham.foodmonitor.dto.OcrHealthDto;
import com.anandham.foodmonitor.dto.OcrScanResultDto;
import com.anandham.foodmonitor.exception.BadRequestException;
import com.anandham.foodmonitor.exception.OcrServiceException;
import java.io.IOException;
import java.net.SocketTimeoutException;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.multipart.MultipartFile;

@Service
public class OcrClientService {

    private static final Logger log = LoggerFactory.getLogger(OcrClientService.class);
    private static final long MAX_UPLOAD_BYTES = 15L * 1024L * 1024L;
    private static final Set<String> ALLOWED_CONTENT_TYPES = Set.of(
            "image/jpeg",
            "image/jpg",
            "image/png",
            "image/webp");
    private static final Set<String> ALLOWED_MODES = Set.of("auto", "printed", "handwriting");

    private final boolean enabled;
    private final String serviceUrl;
    private final String apiKey;
    private final RestClient restClient;
    private final RestClient healthClient;

    public OcrClientService(
            @Value("${app.ocr.enabled:true}") boolean enabled,
            @Value("${app.ocr.service-url:http://localhost:8090}") String serviceUrl,
            @Value("${app.ocr.api-key:}") String apiKey,
            @Value("${app.ocr.connect-timeout-seconds:5}") int connectTimeoutSeconds,
            @Value("${app.ocr.timeout-seconds:45}") int readTimeoutSeconds) {
        this.enabled = enabled;
        this.serviceUrl = serviceUrl == null ? "" : serviceUrl.trim().replaceAll("/+$", "");
        this.apiKey = apiKey == null ? "" : apiKey.trim();

        SimpleClientHttpRequestFactory scanFactory = new SimpleClientHttpRequestFactory();
        scanFactory.setConnectTimeout(Duration.ofSeconds(Math.max(1, connectTimeoutSeconds)));
        scanFactory.setReadTimeout(Duration.ofSeconds(Math.max(5, readTimeoutSeconds)));

        SimpleClientHttpRequestFactory healthFactory = new SimpleClientHttpRequestFactory();
        healthFactory.setConnectTimeout(Duration.ofSeconds(4));
        healthFactory.setReadTimeout(Duration.ofSeconds(10));

        this.restClient = RestClient.builder()
                .baseUrl(this.serviceUrl)
                .requestFactory(scanFactory)
                .build();
        this.healthClient = RestClient.builder()
                .baseUrl(this.serviceUrl)
                .requestFactory(healthFactory)
                .build();
    }

    public OcrHealthDto checkHealth() {
        if (!enabled || serviceUrl.isBlank()) {
            return new OcrHealthDto("DISABLED", "anbin-illam-ocr", null, false, List.of(), false);
        }
        try {
            RemoteHealthResponse remote = healthClient.get()
                    .uri("/health")
                    .retrieve()
                    .body(RemoteHealthResponse.class);
            if (remote == null) {
                return new OcrHealthDto("DOWN", "anbin-illam-ocr", null, false, List.of(), true);
            }
            return new OcrHealthDto(
                    remote.status(),
                    remote.service(),
                    remote.primaryEngine(),
                    Boolean.TRUE.equals(remote.handwritingSupported()),
                    remote.engines() != null ? remote.engines() : List.of(),
                    true);
        } catch (Exception ex) {
            log.debug("OCR service health check failed ({}): {}", serviceUrl, ex.getMessage());
            String status = ex.getCause() instanceof SocketTimeoutException ? "SLEEPING" : "DOWN";
            return new OcrHealthDto(status, "anbin-illam-ocr", null, false, List.of(), true);
        }
    }

    private record RemoteHealthResponse(
            String status,
            String service,
            String primaryEngine,
            Boolean handwritingSupported,
            List<OcrHealthDto.EngineStatus> engines) {
    }

    public OcrScanResultDto scanReceipt(MultipartFile file, String mode) {
        if (!enabled || serviceUrl.isBlank()) {
            throw new OcrServiceException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "Local OCR service is disabled in backend configuration.");
        }
        if (file == null || file.isEmpty()) {
            throw new BadRequestException("Receipt image file is required for OCR scanning");
        }
        if (file.getSize() > MAX_UPLOAD_BYTES) {
            throw new BadRequestException("Receipt image exceeds maximum allowed size (15 MB)");
        }

        String contentType = file.getContentType() != null
                ? file.getContentType().toLowerCase(Locale.ROOT)
                : "";
        if (!contentType.isEmpty() && !ALLOWED_CONTENT_TYPES.contains(contentType)) {
            throw new BadRequestException("Unsupported image format. Upload JPEG, PNG, or WebP.");
        }

        String normalizedMode = mode == null ? "auto" : mode.trim().toLowerCase(Locale.ROOT);
        if (!ALLOWED_MODES.contains(normalizedMode)) {
            throw new BadRequestException("Invalid OCR mode. Use auto, printed, or handwriting.");
        }

        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException ex) {
            throw new BadRequestException("Unable to read uploaded receipt image");
        }
        if (!hasValidImageSignature(bytes)) {
            throw new BadRequestException("Invalid image file content. Upload a real JPEG, PNG, or WebP receipt photo.");
        }

        String safeFilename = file.getOriginalFilename() != null && !file.getOriginalFilename().isBlank()
                ? file.getOriginalFilename()
                : "receipt.jpg";

        ByteArrayResource fileResource = new ByteArrayResource(bytes) {
            @Override
            public String getFilename() {
                return safeFilename;
            }
        };

        MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
        body.add("file", fileResource);
        body.add("mode", normalizedMode);

        try {
            RestClient.RequestBodySpec requestSpec = restClient.post()
                    .uri("/ocr/scan")
                    .contentType(MediaType.MULTIPART_FORM_DATA);
            if (!apiKey.isEmpty()) {
                requestSpec = requestSpec.header("X-OCR-API-Key", apiKey);
            }
            OcrScanResultDto result = requestSpec
                    .body(body)
                    .retrieve()
                    .body(OcrScanResultDto.class);
            if (result == null) {
                throw new OcrServiceException(
                        HttpStatus.BAD_GATEWAY,
                        "OCR service returned an empty response.");
            }
            return result;
        } catch (RestClientResponseException ex) {
            log.warn("OCR service returned HTTP {}: {}", ex.getStatusCode(), ex.getResponseBodyAsString());
            int statusCode = ex.getStatusCode().value();
            if (statusCode == 400 || statusCode == 413 || statusCode == 422) {
                throw new BadRequestException("OCR service rejected image: " + extractDetail(ex.getResponseBodyAsString()));
            }
            throw new OcrServiceException(
                    HttpStatus.BAD_GATEWAY,
                    "OCR service error (" + statusCode + "). Please enter bill details manually.",
                    ex);
        } catch (ResourceAccessException ex) {
            Throwable root = ex.getCause();
            if (root instanceof SocketTimeoutException) {
                throw new OcrServiceException(
                        HttpStatus.GATEWAY_TIMEOUT,
                        "Local OCR scan timed out. Try a clearer, cropped image or enter details manually.",
                        ex);
            }
            throw new OcrServiceException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "Local OCR service is offline (" + serviceUrl + "). Start ocr-service/start-ocr.bat or enter bill details manually.",
                    ex);
        }
    }

    private boolean hasValidImageSignature(byte[] bytes) {
        if (bytes == null || bytes.length < 12) {
            return false;
        }
        // JPEG: FF D8 FF
        if ((bytes[0] & 0xFF) == 0xFF && (bytes[1] & 0xFF) == 0xD8 && (bytes[2] & 0xFF) == 0xFF) {
            return true;
        }
        // PNG: 89 50 4E 47 0D 0A 1A 0A
        if ((bytes[0] & 0xFF) == 0x89 && bytes[1] == 'P' && bytes[2] == 'N' && bytes[3] == 'G'
                && bytes[4] == 0x0D && bytes[5] == 0x0A && bytes[6] == 0x1A && bytes[7] == 0x0A) {
            return true;
        }
        // WebP: RIFF....WEBP
        if (bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F'
                && bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P') {
            return true;
        }
        return false;
    }

    private String extractDetail(String body) {
        if (body == null || body.isBlank()) {
            return "invalid image";
        }
        String trimmed = body.trim();
        return trimmed.length() > 240 ? trimmed.substring(0, 240) : trimmed;
    }
}
