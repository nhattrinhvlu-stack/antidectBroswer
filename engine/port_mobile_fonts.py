"""Hồ sơ điện thoại: trang web chỉ gọi được phông của Android.
--fingerprint-fonts=<thư mục> chứa các file phông Android (assets/android-fonts). Trên Windows, Chromium 159 cấp phông cho trang qua
FontDataService ở tiến trình trình duyệt; bản vá làm dịch vụ đó chỉ trả phông trong thư mục, theo tên Android đặt (arial -> Roboto...).
Ký tự mà phông Android thiếu (chữ Trung, Nhật, Hàn...) vẫn lấy phông Windows để không ra ô vuông.
Chỉ có tác dụng khi có --fingerprint-phone. Dùng: python port_mobile_fonts.py C:/cr/ucw/build/src   (sau port_mobile.py)"""
import sys
sys.stdout.reconfigure(encoding='utf-8')
from pathlib import Path
src = Path(sys.argv[1]).resolve(); D = 'components/services/font_data/font_data_service_impl'; edits = {}
def text(f):
    if f not in edits: edits[f] = (src / f).read_text(encoding='utf-8')
    return edits[f]
def sub(f, a, b):
    s = text(f); n = s.count(a)
    if n != 1: sys.exit(f'{f}: đoạn neo xuất hiện {n} lần:\n{a}')
    edits[f] = s.replace(a, b)
if 'phone_fonts_' in text(D + '.h'): sys.exit('đã vá sẵn')

sub(D + '.h', '  sk_sp<SkFontMgr> font_manager_;\n', '''  sk_sp<SkFontMgr> font_manager_;

  // A phone profile (--fingerprint-phone with --fingerprint-fonts) serves
  // pages the fonts of an Android phone only: the files of that folder.
  struct PhoneFont {
    sk_sp<SkTypeface> typeface;
    std::string family;       // As in the file, e.g. "Noto Serif".
    std::string family_key;   // Lower case.
    std::vector<std::string> local_names;  // Folded full / PostScript names.
    base::FilePath path;
  };
  std::vector<PhoneFont> phone_fonts_;
  sk_sp<SkTypeface> MatchPhoneFamily(const std::string& family_name,
                                     const SkFontStyle& style) const;
''')
sub(D + '.cc', '#include "base/check.h"\n', '#include "base/check.h"\n#include "base/command_line.h"\n#include "base/files/file_enumerator.h"\n#include "base/strings/string_util.h"\n')
sub(D + '.cc', '#include <algorithm>\n', '#include <algorithm>\n#include <cstdlib>\n')
sub(D + '.h', '#include <optional>\n', '#include <optional>\n#include <string>\n')
sub(D + '.h', '#include "base/containers/hashing_lru_cache.h"\n', '#include "base/containers/hashing_lru_cache.h"\n#include "base/files/file_path.h"\n')
sub(D + '.cc', '''FontDataServiceImpl::FontDataServiceImpl()
    : font_manager_(skia::DefaultFontMgr()),
      unmatched_families_(kUnmatchedFamilyCacheSize),
      local_font_matcher_(LocalFontMatcher::Create()) {
  CHECK(font_manager_);
}
''', r'''// Family names as Android's fonts.xml maps them (lower case). No Windows-only
// name is here: a page that probes for one must find it missing.
struct PhoneFontAlias {
  const char* from;
  const char* to;
};
constexpr PhoneFontAlias kPhoneFontAliases[] = {
    {"sans-serif", "roboto"},
    {"arial", "roboto"},
    {"helvetica", "roboto"},
    {"tahoma", "roboto"},
    {"verdana", "roboto"},
    {"serif", "noto serif"},
    {"times", "noto serif"},
    {"times new roman", "noto serif"},
    {"palatino", "noto serif"},
    {"georgia", "noto serif"},
    {"baskerville", "noto serif"},
    {"goudy", "noto serif"},
    {"fantasy", "noto serif"},
    {"itc stone serif", "noto serif"},
    {"monospace", "droid sans mono"},
    {"sans-serif-monospace", "droid sans mono"},
    {"monaco", "droid sans mono"},
    {"serif-monospace", "cutive mono"},
    {"courier", "cutive mono"},
    {"courier new", "cutive mono"},
    {"casual", "coming soon"},
    {"cursive", "dancing script"},
    {"sans-serif-smallcaps", "carrois gothic sc"},
};

std::string FoldFontName(const std::string& name) {
  return base::UTF16ToUTF8(base::i18n::FoldCase(base::UTF8ToUTF16(name)));
}

FontDataServiceImpl::FontDataServiceImpl()
    : font_manager_(skia::DefaultFontMgr()),
      unmatched_families_(kUnmatchedFamilyCacheSize),
      local_font_matcher_(LocalFontMatcher::Create()) {
  CHECK(font_manager_);

  const base::CommandLine& command_line =
      *base::CommandLine::ForCurrentProcess();
  if (!command_line.HasSwitch("fingerprint-phone")) {
    return;
  }
  const base::FilePath dir =
      command_line.GetSwitchValuePath("fingerprint-fonts");
  if (dir.empty()) {
    return;
  }
  std::vector<base::FilePath> files;
  base::FileEnumerator enumerator(dir, false, base::FileEnumerator::FILES);
  for (base::FilePath file = enumerator.Next(); !file.empty();
       file = enumerator.Next()) {
    if (file.MatchesExtension(FILE_PATH_LITERAL(".ttf")) ||
        file.MatchesExtension(FILE_PATH_LITERAL(".otf"))) {
      files.push_back(file);
    }
  }
  std::sort(files.begin(), files.end());
  for (const base::FilePath& file : files) {
    sk_sp<SkTypeface> typeface =
        font_manager_->makeFromFile(file.AsUTF8Unsafe().c_str(), 0);
    if (!typeface) {
      continue;
    }
    SkString family;
    typeface->getFamilyName(&family);
    PhoneFont font;
    font.family = std::string(family.c_str(), family.size());
    font.family_key = FoldFontName(font.family);
    font.path = file;
    SkString postscript;
    if (typeface->getPostScriptName(&postscript) && !postscript.isEmpty()) {
      font.local_names.push_back(
          FoldFontName(std::string(postscript.c_str(), postscript.size())));
    }
    // Full name: the family alone for the regular face, else family + style
    // as the file name spells it ("Roboto-BoldItalic" -> "roboto bold italic").
    const SkFontStyle style = typeface->fontStyle();
    std::string full = font.family;
    if (style.weight() >= SkFontStyle::kBold_Weight) {
      full += " Bold";
    } else if (style.weight() == SkFontStyle::kMedium_Weight) {
      full += " Medium";
    } else if (style.weight() <= SkFontStyle::kLight_Weight) {
      full += " Light";
    }
    if (style.slant() != SkFontStyle::kUpright_Slant) {
      full += " Italic";
    }
    font.local_names.push_back(FoldFontName(full));
    font.typeface = std::move(typeface);
    phone_fonts_.push_back(std::move(font));
  }
  // Blink cannot run without its default fonts: all three or nothing.
  for (const char* needed : {"roboto", "noto serif", "droid sans mono"}) {
    if (std::ranges::none_of(phone_fonts_, [needed](const PhoneFont& font) {
          return font.family_key == needed;
        })) {
      phone_fonts_.clear();
      break;
    }
  }
}

sk_sp<SkTypeface> FontDataServiceImpl::MatchPhoneFamily(
    const std::string& family_name,
    const SkFontStyle& style) const {
  std::string key = FoldFontName(family_name);
  for (const PhoneFontAlias& alias : kPhoneFontAliases) {
    if (key == alias.from) {
      key = alias.to;
      break;
    }
  }
  const PhoneFont* best = nullptr;
  int best_score = 0;
  for (const PhoneFont& font : phone_fonts_) {
    if (font.family_key != key) {
      continue;
    }
    const SkFontStyle found = font.typeface->fontStyle();
    const int score = (found.slant() != style.slant() ? 10000 : 0) +
                      std::abs(found.width() - style.width()) * 1000 +
                      std::abs(found.weight() - style.weight());
    if (!best || score < best_score) {
      best = &font;
      best_score = score;
    }
  }
  return best ? best->typeface : nullptr;
}
''')
sub(D + '.cc', '''    const SkFontStyle& requested_style) {
#if BUILDFLAG(IS_WIN)
  static const std::string kFamiliesWithRequiredStyles[] = {
''', '''    const SkFontStyle& requested_style) {
  if (!phone_fonts_.empty()) {
    // The phone's families are complete; "helvetica" is Roboto there.
    return true;
  }
#if BUILDFLAG(IS_WIN)
  static const std::string kFamiliesWithRequiredStyles[] = {
''')
sub(D + '.cc', '''  DCHECK_CALLED_ON_VALID_SEQUENCE(sequence_checker_);
  const bool cache_unmatched =
''', '''  DCHECK_CALLED_ON_VALID_SEQUENCE(sequence_checker_);
  if (!phone_fonts_.empty()) {
    MatchResult phone;
    phone.typeface = MatchPhoneFamily(family_name, style);
    phone.no_such_family = !phone.typeface;
    return phone;
  }
  const bool cache_unmatched =
''')
sub(D + '.cc', '''  sk_sp<SkTypeface> typeface = font_manager_->matchFamilyStyleCharacter(
      family_name.c_str(), sk_font_style, bcp47s_array.data(), bcp47s.size(),
      character);
''', '''  sk_sp<SkTypeface> typeface;
  if (!phone_fonts_.empty()) {
    // Fallback inside the phone's own fonts first, in the order Android tries
    // them; Windows fonts only for characters none of them has.
    static constexpr const char* kOrder[] = {
        "roboto", "noto color emoji", "noto sans symbols",
        "noto sans symbols 2", ""};
    for (const char* wanted : kOrder) {
      for (const PhoneFont& font : phone_fonts_) {
        if ((!*wanted || font.family_key == wanted) &&
            font.typeface->unicharToGlyph(character) != 0) {
          typeface = *wanted ? MatchPhoneFamily(font.family, sk_font_style)
                             : font.typeface;
          if (typeface->unicharToGlyph(character) == 0) {
            typeface = font.typeface;
          }
          break;
        }
      }
      if (typeface) {
        break;
      }
    }
  }
  if (!typeface) {
    typeface = font_manager_->matchFamilyStyleCharacter(
        family_name.c_str(), sk_font_style, bcp47s_array.data(), bcp47s.size(),
        character);
  }
''')
sub(D + '.cc', '''  int family_count = font_manager_->countFamilies();
  std::vector<std::string> result;
''', '''  if (!phone_fonts_.empty()) {
    std::vector<std::string> names;
    for (const PhoneFont& font : phone_fonts_) {
      if (!std::ranges::contains(names, font.family)) {
        names.push_back(font.family);
      }
    }
    std::move(callback).Run(std::move(names));
    return;
  }
  int family_count = font_manager_->countFamilies();
  std::vector<std::string> result;
''')
sub(D + '.cc', '''  sk_sp<SkTypeface> typeface = font_manager_->legacyMakeTypeface(
      family_name ? family_name->c_str() : nullptr, sk_font_style);
''', '''  sk_sp<SkTypeface> typeface;
  if (!phone_fonts_.empty()) {
    // The default typeface of the phone when the family is unknown.
    if (family_name) {
      typeface = MatchPhoneFamily(*family_name, sk_font_style);
    }
    if (!typeface) {
      typeface = MatchPhoneFamily("roboto", sk_font_style);
    }
  } else {
    typeface = font_manager_->legacyMakeTypeface(
        family_name ? family_name->c_str() : nullptr, sk_font_style);
  }
''')
sub(D + '.cc', '''  if (local_font_matcher_) {
    auto iter = local_unique_name_to_match_result_.find(folded_name);
''', '''  if (!phone_fonts_.empty()) {
    // CSS local(): only the phone's fonts, by full or PostScript name.
    for (const PhoneFont& font : phone_fonts_) {
      if (!std::ranges::contains(font.local_names, folded_name)) {
        continue;
      }
      base::File font_file(font.path,
                           base::File::FLAG_OPEN | base::File::FLAG_READ |
                               base::File::FLAG_WIN_EXCLUSIVE_WRITE);
      if (font_file.IsValid()) {
        auto result = mojom::MatchFamilyNameResult::New();
        result->ttc_index = 0;
        result->typeface_data =
            mojom::TypefaceData::NewFontFile(mojom::TypefaceFile::New(
                std::move(font_file), GetUniqueFileId(font.path)));
        std::move(callback).Run(std::move(result));
        return;
      }
    }
    std::move(callback).Run(nullptr);
    return;
  }
  if (local_font_matcher_) {
    auto iter = local_unique_name_to_match_result_.find(folded_name);
''')

# system-ui: phông hệ thống của Android
F = 'third_party/blink/renderer/platform/fonts/win/font_cache_skia_win.cc'
if 'fingerprint-phone' not in text(F):
    sub(F, '''const AtomicString& FontCache::SystemFontFamily() {
  return MenuFontFamily();
}
''', '''const AtomicString& FontCache::SystemFontFamily() {
  // A phone profile (--fingerprint-phone) has Android's system font.
  if (base::CommandLine::ForCurrentProcess()->HasSwitch("fingerprint-phone")) {
    DEFINE_STATIC_LOCAL(const AtomicString, phone_font, ("Roboto"));
    return phone_font;
  }
  return MenuFontFamily();
}
''')
    sub(F, '#include "base/debug/alias.h"\n', '#include "base/command_line.h"\n#include "base/debug/alias.h"\n')
# Tên Android ánh xạ (Arial -> Roboto): phía trang không được loại phông chỉ vì tên file khác tên gọi
if 'phone_fonts' not in text(F):
    sub(F, '''    if (!typeface ||
        !TypefacesMatchesFamily(typeface.get(), creation_params.Family())) {
      AtomicString adjusted_name;
''', '''    // A phone profile (--fingerprint-phone) gets its fonts under the names
    // Android maps ("Arial" is Roboto there), so the name need not match.
    const bool phone_fonts =
        base::CommandLine::ForCurrentProcess()->HasSwitch("fingerprint-phone");
    if (!typeface ||
        (!phone_fonts &&
         !TypefacesMatchesFamily(typeface.get(), creation_params.Family()))) {
      AtomicString adjusted_name;
''')
for f, s in edits.items(): (src / f).write_text(s, encoding='utf-8', newline='\n')
print('XONG', len(edits), 'file')
