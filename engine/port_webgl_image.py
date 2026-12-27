"""Ảnh WebGL khác nhau theo hồ sơ. Chạy SAU port_gpu_card.py: python port_webgl_image.py <src>
--fingerprint-webgl-image=<x>,<y>: lệch khung nhìn Direct3D 11, đơn vị 1/256 điểm ảnh, từ -15 đến 15. App chỉ dùng số dương: số âm làm mất hàng điểm ảnh ở mép.
Không sửa điểm ảnh nào. Dưới 1/16 điểm ảnh thì cạnh trùng lưới điểm ảnh vẫn phủ đúng các mẫu khử răng cưa, nên hình chữ nhật và màu phẳng
không đổi; chỉ cạnh xiên và dải màu đổi nhẹ. Bỏ qua chương trình có đọc texture (chép ảnh, tính toán trên GPU) và mọi thứ ngoài WebGL (Canvas 2D, giao diện)."""
import sys
sys.stdout.reconfigure(encoding='utf-8')
from pathlib import Path
src = Path(sys.argv[1]).resolve(); edits = {}
def sub(f, a, b):
    if f not in edits: edits[f] = (src / f).read_text(encoding='utf-8')
    n = edits[f].count(a)
    if n != 1: sys.exit(f'{f}: đoạn neo xuất hiện {n} lần:\n{a}')
    edits[f] = edits[f].replace(a, b)
S = 'components/ungoogled/ungoogled_switches'
sub(S + '.cc', 'const char kFingerprintGpu[] = "fingerprint-gpu";\n', 'const char kFingerprintGpu[] = "fingerprint-gpu";\nconst char kFingerprintWebGLImage[] = "fingerprint-webgl-image";\n')
sub(S + '.h', 'extern const char kFingerprintGpu[];\n', 'extern const char kFingerprintGpu[];\nCOMPONENT_EXPORT(UNGOOGLED) extern const char kFingerprintWebGLImage[];\n')
G = 'content/browser/gpu/gpu_process_host.cc'
sub(G, 'static const char* const kSwitchNames[] = {\n', 'static const char* const kSwitchNames[] = {\n    "fingerprint-webgl-image",  // Read by ANGLE, see StateManager11.cpp.\n')
M = 'third_party/angle/src/libANGLE/renderer/d3d/d3d11/StateManager11'
sub(M + '.h', '    gl::Offset mCurViewportOffset;\n', '    gl::Offset mCurViewportOffset;\n\n    // Whether the per-profile sub-pixel offset is part of the applied viewport.\n    bool mCurSubpixelOffset = false;\n')
sub(M + '.cpp', 'void StateManager11::syncViewport(const gl::Context *context)\n{\n', '''namespace
{
struct SubpixelOffset
{
    float x = 0.0f;
    float y = 0.0f;
};

// --fingerprint-webgl-image=x,y in 1/256 pixel, the subpixel precision of Direct3D 11. Below 1/16
// pixel, edges on the pixel grid keep covering the same standard sample positions.
const SubpixelOffset &GetSubpixelOffset()
{
    static const SubpixelOffset offset = [] {
        SubpixelOffset parsed;
        const char *found = strstr(GetCommandLineA(), "--fingerprint-webgl-image=");
        int x = 0;
        int y = 0;
        if (found && sscanf_s(found, "--fingerprint-webgl-image=%d,%d", &x, &y) == 2 &&
            abs(x) < 16 && abs(y) < 16)
        {
            parsed.x = static_cast<float>(x) / 256.0f;
            parsed.y = static_cast<float>(y) / 256.0f;
        }
        return parsed;
    }();
    return offset;
}

// Programs that read textures are left alone so that copies stay exact.
bool WantsSubpixelOffset(const gl::Context *context)
{
    const SubpixelOffset &offset = GetSubpixelOffset();
    if ((offset.x == 0.0f && offset.y == 0.0f) || !context->isWebGL())
    {
        return false;
    }
    const gl::ProgramExecutable *executable = context->getState().getProgramExecutable();
    return executable && executable->getSamplerBindings().empty() &&
           executable->getImageBindings().empty();
}
}  // namespace

void StateManager11::syncViewport(const gl::Context *context)
{
''')
sub(M + '.cpp', '    mRenderer->getDeviceContext()->RSSetViewports(1, &dxViewport);\n', '''    mCurSubpixelOffset = WantsSubpixelOffset(context);
    if (mCurSubpixelOffset)
    {
        dxViewport.TopLeftX += GetSubpixelOffset().x;
        dxViewport.TopLeftY += GetSubpixelOffset().y;
    }

    mRenderer->getDeviceContext()->RSSetViewports(1, &dxViewport);
''')
sub(M + '.cpp', '    auto dirtyBitsCopy = mInternalDirtyBits & mGraphicsDirtyBitsMask;\n', '''    if (mCurSubpixelOffset != WantsSubpixelOffset(context))
    {
        mInternalDirtyBits.set(DIRTY_BIT_VIEWPORT_STATE);
    }

    auto dirtyBitsCopy = mInternalDirtyBits & mGraphicsDirtyBitsMask;
''')
for f, s in edits.items(): (src / f).write_text(s, encoding='utf-8', newline='\n')
print('Đã sửa', len(edits), 'file')
