"""Build lõi sau prepare.py và port.py. Dùng: python build.py <ucw> <số luồng> [bước]
Bước: rust, args, gn, bindgen, crubit, chrome. Bước đã xong được bỏ qua, nên chạy lại là làm tiếp từ chỗ dừng."""
import importlib.util, os, shutil, subprocess, sys, time
from pathlib import Path
root, jobs = Path(sys.argv[1]).resolve(), sys.argv[2]; only = sys.argv[3:]
src = root / 'build/src'; tc = src / 'third_party/rust-toolchain'; out = src / 'out/Default'
MIN_FREE_GB = 6; sys.stdout.reconfigure(encoding='utf-8')
def env():
    vw = Path(os.environ['ProgramFiles(x86)']) / 'Microsoft Visual Studio/Installer/vswhere.exe'
    vs = subprocess.run([str(vw), '-products', '*', '-latest', '-property', 'installationPath'], capture_output=True, text=True, check=True).stdout.strip()
    bat = Path(vs) / 'VC/Auxiliary/Build/vcvars64.bat'
    r = subprocess.run(f'cmd /s /c ""{bat}" >nul && set"', capture_output=True, text=True, check=True).stdout
    e = dict(l.split('=', 1) for l in r.splitlines() if '=' in l and not l.startswith('='))
    e['DEPOT_TOOLS_WIN_TOOLCHAIN'] = '0'; e['vs2026_install'] = vs; e['NINJA'] = str(src / 'third_party/ninja/ninja.exe')
    # GN cần python3 trong PATH: chép python.exe của venv thành python3.exe. V8 metagen cần gn trong PATH
    k = next(x for x in e if x.upper() == 'PATH'); e[k] = str(Path(sys.executable).parent) + ';' + str(out) + ';' + e[k]; return e
E = env()
def run(*a, **k):
    e = {**E, **k}; print('>', *a, flush=True); p = subprocess.Popen([str(x) for x in a], cwd=src, env=e)
    while p.poll() is None:
        time.sleep(5)
        if shutil.disk_usage(src).free < MIN_FREE_GB * 2**30:
            subprocess.run(['taskkill', '/PID', str(p.pid), '/T', '/F']); sys.exit(f'DỪNG: ổ đĩa còn dưới {MIN_FREE_GB} GB')
    if p.returncode: sys.exit(f'LỖI {p.returncode}: {a[0]}')
def stage(name, fn):
    m = root / 'build' / f'.done-{name}'
    if (only and name not in only) or (m.exists() and name != 'chrome'): return
    t = time.time(); print('==', name, flush=True); fn(); m.write_text('ok'); print('xong', name, round(time.time() - t), 's', flush=True)
def rust():
    for arch in ('x64', 'x86', 'arm'):
        for d in (('bin', 'lib') if arch == 'x64' else ('lib',)):
            (tc / d).mkdir(parents=True, exist_ok=True)
            for s in (src / f'third_party/rust-toolchain-{arch}').glob(f'*/{d}/*'):
                shutil.copytree(s, tc / d / s.name, dirs_exist_ok=True) if s.is_dir() else shutil.copy2(s, tc / d / s.name)
    for s in (src / 'third_party/rust-toolchain-x64-dev').glob('*/lib/*'): shutil.copytree(s, tc / 'lib' / s.name, dirs_exist_ok=True)
    v = subprocess.run([str(src / 'third_party/rust-toolchain-x64/rustc/bin/rustc.exe'), '--version'], capture_output=True, text=True, check=True).stdout
    (tc / 'INSTALLED_VERSION').write_text(v)
def args():
    out.mkdir(parents=True, exist_ok=True)
    clang = Path(list(importlib.util.find_spec('clang').submodule_search_locations)[0]).parent.resolve()
    g = '\n'.join((root / f).read_text(encoding='utf-8') for f in ('ungoogled-chromium/flags.gn', 'flags.windows.gn'))
    g += f'\nchrome_pgo_phase=0\nv8_metagen_libclang_so="{(src / "third_party/llvm-build/Release+Asserts/bin/libclang.dll").as_posix()}"\nv8_metagen_libclang_bindings_dir="{clang.as_posix()}"\n'
    (out / 'args.gn').write_text(g, encoding='utf-8')
def gn():
    if not (out / 'gn.exe').exists(): run(sys.executable, 'tools/gn/bootstrap/bootstrap.py', '-o', 'out/Default/gn.exe', '--skip-generate-buildfiles')
    run(out / 'gn.exe', 'gen', 'out/Default', '--fail-on-unused-args')
def crubit():
    root_c = tc / 'crubit'; target = src / 'out/crubit'; exe = root_c / 'bin/cc_bindings_from_rs.exe'
    run(tc / 'bin/cargo.exe', 'build', '--release', '--locked', '-p', 'cc_bindings_from_rs', '--bin', 'cc_bindings_from_rs', '--manifest-path', root_c / 'lib/third_party/crubit/Cargo.toml', '--target-dir', target,
        RUSTC=str(tc / 'bin/rustc.exe'), CARGO_HOME=str(target / 'cargo_home'), RUSTFLAGS='-Ctarget-feature=+crt-static')
    exe.parent.mkdir(parents=True, exist_ok=True); shutil.copy2(target / 'release/cc_bindings_from_rs.exe', exe)
    for d in (tc / 'bin').glob('*.dll'): shutil.copy2(d, exe.parent / d.name)
    subprocess.run([str(exe), '--help'], stdout=subprocess.DEVNULL, check=True)
stage('rust', rust); stage('args', args); stage('gn', gn)
stage('bindgen', lambda: run(sys.executable, 'tools/rust/build_bindgen.py', '--skip-test')); stage('crubit', crubit)
# Biên dịch trước các file fingerprint để lộ lỗi sớm
OURS = ['third_party/blink/renderer/core/frame/navigator.cc', 'third_party/blink/renderer/core/frame/navigator_concurrent_hardware.cc', 'third_party/blink/renderer/core/timezone/timezone_controller.cc', 'third_party/blink/common/device_memory/approximated_device_memory.cc', 'components/embedder_support/user_agent_utils.cc', 'components/ungoogled/ungoogled_switches.cc', 'third_party/blink/renderer/modules/webgl/webgl_fingerprint.cc', 'third_party/blink/renderer/modules/webgl/webgl_rendering_context_base.cc', 'third_party/blink/renderer/modules/webgl/webgl2_rendering_context_base.cc', 'v8/src/inspector/v8-runtime-agent-impl.cc',
    *['third_party/blink/renderer/' + f for f in ('modules/webgpu/gpu_adapter.cc', 'modules/peerconnection/peer_connection_dependency_factory.cc', 'platform/p2p/filtering_network_manager.cc', 'platform/p2p/host_address_request.cc', 'platform/p2p/mdns_responder_adapter.cc', 'platform/p2p/ipc_socket_factory.cc')], 'content/browser/renderer_host/render_process_host_impl.cc', 'content/browser/gpu/gpu_process_host.cc', 'third_party/angle/src/libANGLE/renderer/d3d/d3d11/StateManager11.cpp']
# Biên dịch riêng vài file: python build.py <ucw> <luồng> file:<đường dẫn> ...
extra = [a[5:] for a in only if a.startswith('file:')]
if extra: run(src / 'third_party/ninja/ninja.exe', '-j', jobs, '-k', '0', '-C', 'out/Default', *[f'../../{f}^' for f in extra]); sys.exit(0)
stage('ours', lambda: run(src / 'third_party/ninja/ninja.exe', '-j', jobs, '-C', 'out/Default', *[f'../../{f}^' for f in OURS]))
stage('chrome', lambda: run(src / 'third_party/ninja/ninja.exe', '-j', jobs, '-C', 'out/Default', 'chrome'))
print('XONG')
