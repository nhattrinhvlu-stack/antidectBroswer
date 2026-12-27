"""Hồ sơ điện thoại: phép thử loại chip. `f[0] = Infinity - Infinity` trên Float32Array cho byte cao 255 ở chip
Intel/AMD và 127 ở chip ARM. Cờ V8 --fp-arm-nan (app thêm qua --js-flags cho hồ sơ điện thoại) đổi NaN mặc định
của x86 thành NaN mặc định của ARM lúc ghi vào mảng số thực.
Mới phủ đường chạy thông dịch và runtime; chưa phủ Maglev/TurboFan, DataView, WebAssembly.
Dùng: python port_mobile_nan.py C:/cr/ucw/build/src   (sau port_mobile.py)"""
import sys
sys.stdout.reconfigure(encoding='utf-8')
from pathlib import Path
v8 = Path(sys.argv[1]).resolve() / 'v8'
def patch(rel, pairs):
    f = v8 / rel; s = f.read_text(encoding='utf-8')
    if 'fp_arm_nan' in s or 'FpArmNan' in s: print('đã vá sẵn:', rel); return
    for a, b in pairs:
        if s.count(a) != 1: sys.exit(f'{rel}: đoạn neo xuất hiện {s.count(a)} lần:\n{a}')
        s = s.replace(a, b)
    f.write_text(s, encoding='utf-8', newline='\n'); print('đã vá:', rel)

patch('src/flags/flag-definitions.h', [('''DEFINE_BOOL(builtin_subclassing, true,
            "subclassing support in built-in methods")
''', '''DEFINE_BOOL(builtin_subclassing, true,
            "subclassing support in built-in methods")

DEFINE_BOOL(fp_arm_nan, false,
            "store the x86 default NaN into float typed arrays as the ARM "
            "default NaN")
''')])
patch('src/codegen/external-reference.h', [('''  V(address_of_builtin_subclassing_flag, "v8_flags.builtin_subclassing")       \\
''', '''  V(address_of_builtin_subclassing_flag, "v8_flags.builtin_subclassing")       \\
  V(address_of_fp_arm_nan_flag, "v8_flags.fp_arm_nan")                         \\
''')])
patch('src/codegen/external-reference.cc', [('''ExternalReference ExternalReference::address_of_builtin_subclassing_flag() {
  return ExternalReference(&v8_flags.builtin_subclassing);
}
''', '''ExternalReference ExternalReference::address_of_builtin_subclassing_flag() {
  return ExternalReference(&v8_flags.builtin_subclassing);
}

ExternalReference ExternalReference::address_of_fp_arm_nan_flag() {
  return ExternalReference(&v8_flags.fp_arm_nan);
}
''')])
patch('src/codegen/code-stub-assembler.h', [('''  TNode<BoolT> HasBuiltinSubclassingFlag() {
    return LoadRuntimeFlag(
        ExternalReference::address_of_builtin_subclassing_flag());
  }
''', '''  TNode<BoolT> HasBuiltinSubclassingFlag() {
    return LoadRuntimeFlag(
        ExternalReference::address_of_builtin_subclassing_flag());
  }

  // With --fp-arm-nan, turn the x86 default NaN into the ARM default NaN.
  TNode<Float32T> FpArmNan32(TNode<Float32T> value);
  TNode<Float64T> FpArmNan64(TNode<Float64T> value);
''')])
patch('src/codegen/code-stub-assembler.cc', [('''template <>
TNode<Float32T> CodeStubAssembler::PrepareValueForWriteToTypedArray<Float32T>(
''', '''TNode<Float32T> CodeStubAssembler::FpArmNan32(TNode<Float32T> value) {
  TVARIABLE(Float32T, var_result, value);
  Label done(this, &var_result);
  GotoIfNot(Word32Equal(BitcastFloat32ToInt32(value),
                        Uint32Constant(0xFFC00000u)),
            &done);
  GotoIfNot(LoadRuntimeFlag(ExternalReference::address_of_fp_arm_nan_flag()),
            &done);
  var_result = BitcastInt32ToFloat32(Int32Constant(0x7FC00000));
  Goto(&done);
  BIND(&done);
  return var_result.value();
}

TNode<Float64T> CodeStubAssembler::FpArmNan64(TNode<Float64T> value) {
  TVARIABLE(Float64T, var_result, value);
  Label done(this, &var_result);
  GotoIfNot(Word64Equal(BitcastFloat64ToInt64(value),
                        Int64Constant(static_cast<int64_t>(
                            uint64_t{0xFFF8000000000000}))),
            &done);
  GotoIfNot(LoadRuntimeFlag(ExternalReference::address_of_fp_arm_nan_flag()),
            &done);
  var_result = BitcastInt64ToFloat64(Int64Constant(0x7FF8000000000000));
  Goto(&done);
  BIND(&done);
  return var_result.value();
}

template <>
TNode<Float32T> CodeStubAssembler::PrepareValueForWriteToTypedArray<Float32T>(
'''), ('''    var_result = TruncateFloat64ToFloat32(value);
    Goto(&done);
''', '''    var_result = FpArmNan32(TruncateFloat64ToFloat32(value));
    Goto(&done);
'''), ('''    var_result =
        LoadObjectField<Float64T>(heap_object, offsetof(HeapNumber, value_));
    Goto(&done);
''', '''    var_result = FpArmNan64(
        LoadObjectField<Float64T>(heap_object, offsetof(HeapNumber, value_)));
    Goto(&done);
''')])
ARM32 = '''  float result = DoubleToFloat32(value);
  if (v8_flags.fp_arm_nan && base::bit_cast<uint32_t>(result) == 0xFFC00000u)
      [[unlikely]] {
    return base::bit_cast<float>(uint32_t{0x7FC00000});
  }
  return result;
}
'''
patch('src/objects/elements.cc', [('''float TypedElementsAccessor<FLOAT32_ELEMENTS>::FromScalar(double value) {
  return DoubleToFloat32(value);
}
''', '''float TypedElementsAccessor<FLOAT32_ELEMENTS>::FromScalar(double value) {
''' + ARM32), ('''float TypedElementsAccessor<RAB_GSAB_FLOAT32_ELEMENTS>::FromScalar(
    double value) {
  return DoubleToFloat32(value);
}
''', '''float TypedElementsAccessor<RAB_GSAB_FLOAT32_ELEMENTS>::FromScalar(
    double value) {
''' + ARM32), ('''double TypedElementsAccessor<FLOAT64_ELEMENTS>::FromScalar(double value) {
  return value;
}
''', '''double TypedElementsAccessor<FLOAT64_ELEMENTS>::FromScalar(double value) {
  if (v8_flags.fp_arm_nan &&
      base::bit_cast<uint64_t>(value) == uint64_t{0xFFF8000000000000})
      [[unlikely]] {
    return base::bit_cast<double>(uint64_t{0x7FF8000000000000});
  }
  return value;
}
''')])
