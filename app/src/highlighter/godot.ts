/// <reference path="./globals.d.ts" />

import {
  defineMode,
  defineMIME,
  getMode,
} from 'codemirror/addon/runmode/runmode.node.js'

// Godot (3 and 4): GDScript on CodeMirror's Python mode, shaders on its C-like
// one (GLSL-like), and scenes, resources and project.godot (ConfigFile) here.

const words = (text: string) => text.split(/\s+/).filter(w => w !== '')

const gdKeywords = words(`
  if elif else for while match when break continue pass return class
  class_name extends is in as self super signal func static const enum var
  breakpoint preload await yield assert void and or not
  tool onready export setget remote master puppet remotesync mastersync
  puppetsync sync slave`)

const gdAtoms = new Set(words('true false null PI TAU INF NAN'))

/** Python keywords GDScript lacks: plain names there (`from`, `with`...). */
const pythonOnly = new Set(
  words(`def del except finally from global import lambda raise try with
    nonlocal True False None async aiter anext exec print case`)
)

const gdBuiltins = words(`
  Variant bool int float String StringName NodePath Vector2 Vector2i Vector3
  Vector3i Vector4 Vector4i Rect2 Rect2i Transform2D Transform3D Transform
  Plane Quaternion Quat AABB Basis Projection Color RID Object Callable Signal
  Dictionary Array PackedByteArray PackedInt32Array PackedInt64Array
  PackedFloat32Array PackedFloat64Array PackedStringArray PackedVector2Array
  PackedVector3Array PackedVector4Array PackedColorArray
  abs absf absi acos acosh angle_difference asin asinh atan atan2 atanh
  bezier_derivative bezier_interpolate bytes_to_var ceil ceilf ceili clamp
  clampf clampi cos cosh cubic_interpolate db_to_linear deg_to_rad ease
  error_string exp floor floorf floori fmod fposmod hash instance_from_id
  inverse_lerp is_equal_approx is_finite is_inf is_instance_id_valid
  is_instance_valid is_nan is_same is_zero_approx lerp lerp_angle lerpf
  linear_to_db log max maxf maxi min minf mini move_toward nearest_po2
  pingpong posmod pow print print_rich print_verbose printerr printraw prints
  printt push_error push_warning rad_to_deg rand_from_seed randf randf_range
  randfn randi randi_range randomize remap rotate_toward round roundf roundi
  seed sign signf signi sin sinh smoothstep snapped snappedf snappedi sqrt
  step_decimals str str_to_var tan tanh type_convert type_string typeof
  var_to_bytes var_to_str weakref wrap wrapf wrapi
  Color8 char convert dict_to_inst get_stack inst_to_dict is_instance_of len
  load print_debug print_stack range type_exists
  deg2rad rad2deg stepify funcref`)

/**
 * Python's mode with GDScript's words, plus: `$Node/Path` node references,
 * names after `func`/`class_name`/`signal` as definitions, constants
 * (`MAX_SPEED`) as atoms and PascalCase names (engine classes) as types.
 */
defineMode('gdscript', config => {
  const python = getMode(config, {
    name: 'python',
    extra_keywords: gdKeywords,
    extra_builtins: gdBuiltins,
  })
  return {
    ...python,
    name: 'gdscript',
    token(stream, state) {
      if (!stream.sol() && stream.match(/^\$("[^"]*"?|[\w/%]+)/)) {
        return 'variable-2'
      }
      const style = python.token(stream, state)
      // Annotations (@export, @onready) as one token; GDScript has no `@` operator.
      if (stream.current() === '@' && stream.match(/^\w+/)) {
        return 'meta'
      }
      const text = stream.current()
      if (gdAtoms.has(text)) {
        return 'atom'
      }
      if (style === 'keyword') {
        return pythonOnly.has(text) ? null : style
      }
      if (style !== 'variable') {
        return style
      }
      const before = stream.string.slice(0, stream.start)
      if (/\b(func|class_name|class|signal|enum)\s+$/.test(before)) {
        return 'def'
      }
      if (/^[A-Z][A-Z0-9_]+$/.test(text)) {
        return 'atom'
      }
      return /^[A-Z]\w*[a-z]\w*$/.test(text) ? 'type' : style
    },
  }
})
defineMIME('text/x-gdscript', 'gdscript')

const toSet = (text: string) => {
  const set: Record<string, boolean> = {}
  for (const word of words(text)) {
    set[word] = true
  }
  return set
}
const shaderAtoms = toSet(`
  true false hint_range source_color hint_color hint_albedo hint_white
  hint_black hint_normal hint_aniso hint_anisotropy hint_default_white
  hint_default_black hint_default_transparent hint_roughness_r
  hint_roughness_g hint_roughness_b hint_roughness_a hint_roughness_normal
  hint_roughness_gray hint_screen_texture hint_depth_texture
  hint_normal_roughness_texture hint_enum filter_nearest filter_linear
  filter_nearest_mipmap filter_linear_mipmap filter_nearest_mipmap_anisotropic
  filter_linear_mipmap_anisotropic repeat_enable repeat_disable
  instance_index`)

defineMIME('text/x-gdshader', {
  name: 'clike',
  keywords: toSet(`
    shader_type render_mode uniform varying const struct return discard break
    continue for while do if else switch case default in out inout instance
    global group_uniforms flat smooth lowp mediump highp`),
  types: toSet(`
    void bool bvec2 bvec3 bvec4 int ivec2 ivec3 ivec4 uint uvec2 uvec3 uvec4
    float vec2 vec3 vec4 mat2 mat3 mat4 sampler2D isampler2D usampler2D
    sampler2DArray isampler2DArray usampler2DArray sampler3D isampler3D
    usampler3D samplerCube samplerCubeArray samplerExternalOES`),
  builtin: toSet(`
    radians degrees sin cos tan asin acos atan sinh cosh tanh asinh acosh
    atanh pow exp log exp2 log2 sqrt inversesqrt abs sign floor trunc round
    roundEven ceil fract mod modf min max clamp mix fma step smoothstep isnan
    isinf floatBitsToInt floatBitsToUint intBitsToFloat uintBitsToFloat length
    distance dot cross normalize reflect refract faceforward matrixCompMult
    outerProduct transpose determinant inverse lessThan greaterThan
    lessThanEqual greaterThanEqual equal notEqual any all not textureSize
    texture textureProj textureLod textureProjLod textureGrad textureProjGrad
    texelFetch textureGather textureQueryLod textureQueryLevels dFdx dFdy
    dFdxCoarse dFdyCoarse dFdxFine dFdyFine fwidth fwidthCoarse fwidthFine
    packHalf2x16 unpackHalf2x16 packUnorm2x16 unpackUnorm2x16 packSnorm2x16
    unpackSnorm2x16 packUnorm4x8 unpackUnorm4x8 packSnorm4x8 unpackSnorm4x8
    bitfieldExtract bitfieldInsert bitfieldReverse bitCount findLSB findMSB
    imulExtended umulExtended uaddCarry usubBorrow ldexp frexp`),
  // Hints, and the built-ins (VERTEX, ALBEDO, TIME...) by being all caps.
  atoms: (word: string) =>
    shaderAtoms[word] === true || /^[A-Z][A-Z0-9_]+$/.test(word),
  blockKeywords: toSet('for while do if else switch struct'),
  typeFirstDefinitions: true,
  hooks: {
    // #include (.gdshaderinc), #define and the rest of the preprocessor.
    '#': (stream: CodeMirror.StringStream) => {
      stream.skipToEnd()
      return 'meta'
    },
  },
})

interface IResourceState {
  /** Inside a `[section attr="..."]` line. */
  header: boolean
  /** A string value spanning lines (embedded shader code, descriptions). */
  string: boolean
}

/** Rest of a string; false when the line ends first. */
function eatString(stream: CodeMirror.StringStream) {
  let escaped = false
  let ch: string | null | undefined
  while ((ch = stream.next()) != null) {
    if (ch === '"' && !escaped) {
      return true
    }
    escaped = !escaped && ch === '\\'
  }
  return false
}

/**
 * Godot's ConfigFile format: .tscn/.tres scenes and resources, project.godot,
 * .import, export_presets.cfg, .gdextension. Sections, keys and Variant values.
 */
defineMode('godot-resource', () => ({
  name: 'godot-resource',
  startState: (): IResourceState => ({ header: false, string: false }),
  token(stream, state: IResourceState) {
    if (state.string) {
      state.string = !eatString(stream)
      return 'string'
    }
    if (stream.sol()) {
      state.header = false
      stream.eatSpace()
      if (stream.match(/^[;#]/)) {
        stream.skipToEnd()
        return 'comment'
      }
      if (stream.match(/^\[[\w/.-]+/)) {
        state.header = true
        return 'header'
      }
      if (stream.match(/^[^\s=;"{}[\]][^=]*?(?=\s*=)/)) {
        return 'property'
      }
    }
    if (stream.eatSpace()) {
      return null
    }
    if (state.header) {
      if (stream.match(/^\w+(?==)/)) {
        return 'attribute'
      }
      if (stream.match(/^\]/)) {
        return 'header'
      }
    }
    if (stream.match(/^[&^]?"/)) {
      state.string = !eatString(stream)
      return 'string'
    }
    if (stream.match(/^-?(\d+(\.\d*)?|\.\d+)(e[-+]?\d+)?\b/i)) {
      return 'number'
    }
    if (stream.match(/^(true|false|null|inf|nan)\b/)) {
      return 'atom'
    }
    // Vector3(...), ExtResource("1_x"), PackedStringArray(...)
    if (stream.match(/^\w+(?=\()/)) {
      return 'builtin'
    }
    stream.next()
    stream.match(/^[^\s"&^(),:[\]{}=]*/)
    return null
  },
}))
defineMIME('text/x-godot-resource', 'godot-resource')
