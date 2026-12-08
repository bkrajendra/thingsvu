#pragma once
// Copy this file to secrets.h (gitignored) and fill in real values.
// Never commit secrets.h.
#include <stdint.h>

static const char* WIFI_SSID     = "your-wifi-ssid";
static const char* WIFI_PASSWORD = "your-wifi-password";
static const char* API_HOST      = "192.168.1.10";  // your PC's LAN IP, not "localhost"
static const uint16_t API_PORT   = 3000;
static const char* DEVICE_TOKEN  = "paste-device-access-token-here";
