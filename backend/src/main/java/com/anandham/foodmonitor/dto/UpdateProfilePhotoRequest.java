package com.anandham.foodmonitor.dto;

import jakarta.validation.constraints.Size;

public record UpdateProfilePhotoRequest(
        @Size(max = 350000, message = "Profile photo is too large (max ~250 KB after compression)")
        String profilePhoto) {
}
