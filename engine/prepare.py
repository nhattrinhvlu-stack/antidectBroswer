"""Chuẩn bị mã nguồn: cắt nhị phân, bung công cụ, áp bản vá ungoogled + Windows. Dùng: python prepare.py <ucw> <cache> <7z>"""
import shutil, sys, subprocess
from pathlib import Path
root, cache, sevenz = Path(sys.argv[1]).resolve(), Path(sys.argv[2]), sys.argv[3]
sys.path.insert(0, str(root / 'ungoogled-chromium' / 'utils'))
import downloads, domain_substitution, prune_binaries, patches
from _common import ENCODING, USE_REGISTRY, ExtractorEnum
src = root / 'build' / 'src'; ug = root / 'ungoogled-chromium'
def stage(name, fn):
    m = root / 'build' / f'.done-{name}'
    if m.exists(): print('bỏ qua', name); return
    print('==', name, flush=True); fn(); m.write_text('ok')
def prune():
    # --tarball của build.py gốc cũng chỉ báo lỗi khi file không xóa được
    bad = prune_binaries.prune_files(src, (ug / 'pruning.list').read_text(encoding=ENCODING).splitlines())
    if bad: print('Không cắt được:', len(bad), list(bad)[:10])
def unpack():
    for d in (src/'third_party/microsoft_dxheaders/src', src/'third_party/devtools-frontend/src/third_party/esbuild'):
        if d.exists(): shutil.rmtree(d); d.mkdir()
    info = downloads.DownloadInfo([root / 'downloads.ini'])
    downloads.check_downloads(info, cache, None)
    ex = {ExtractorEnum.SEVENZIP: sevenz, ExtractorEnum.WINRAR: USE_REGISTRY}
    skip = {'go-arm64'}
    downloads.unpack_downloads(info, cache, [n for n, _ in info.properties_iter() if n not in skip], src, ex)
def patch(d):
    patches.apply_patches(patches.generate_patches_from_series(d, resolve=True), src, patch_bin_path=src / 'third_party/git/usr/bin/patch.exe')
stage('prune', prune); stage('unpack', unpack); stage('ungoogled', lambda: patch(ug / 'patches')); stage('windows', lambda: patch(root / 'patches'))
stage('domains', lambda: domain_substitution.apply_substitution(ug / 'domain_regex.list', ug / 'domain_substitution.list', src, None))
print('XONG')
