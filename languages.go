package main

import "strings"

// The browser has the full picker. These names are used in prompts so the model
// receives a human language name instead of a bare code.
var languageNames = map[string]string{
	"tr": "Türkçe",
	"en": "English",
	"de": "Deutsch",
	"fr": "Français",
	"es": "Español",
	"it": "Italiano",
	"pt": "Português",
	"nl": "Nederlands",
	"ru": "Русский",
	"uk": "Українська",
	"pl": "Polski",
	"ro": "Română",
	"bg": "Български",
	"el": "Ελληνικά",
	"cs": "Čeština",
	"hu": "Magyar",
	"sv": "Svenska",
	"da": "Dansk",
	"fi": "Suomi",
	"no": "Norsk",
	"ar": "العربية",
	"fa": "فارسی",
	"he": "עברית",
	"ur": "اردو",
	"hi": "हिन्दी",
	"az": "Azərbaycanca",
	"kk": "Қазақша",
	"zh": "中文",
	"ja": "日本語",
	"ko": "한국어",
	"id": "Bahasa Indonesia",
	"vi": "Tiếng Việt",
	"th": "ไทย",
}

func validLanguage(code string) bool {
	_, ok := languageNames[strings.ToLower(strings.TrimSpace(code))]
	return ok
}

func languageName(code string) string {
	code = strings.ToLower(strings.TrimSpace(code))
	if name, ok := languageNames[code]; ok {
		return name
	}
	return strings.ToUpper(code)
}
