import { describe, it, before } from 'node:test'
import assert from 'node:assert'
import { runMode } from 'codemirror/addon/runmode/runmode.node.js'

/** [text, style] pairs of a mode's output, skipping unstyled tokens. */
function tokens(text: string, mime: string) {
  const out = new Array<[string, string]>()
  runMode(text, mime, (t, style) => {
    if (style) {
      out.push([t, style])
    }
  })
  return out
}

const styleOf = (out: ReadonlyArray<[string, string]>, text: string) =>
  out.find(([t]) => t === text)?.[1]

describe('godot modes', () => {
  before(async () => {
    await import('codemirror/mode/python/python')
    await import('codemirror/mode/clike/clike')
    await import('../../src/highlighter/godot')
  })

  it('colors GDScript', () => {
    const out = tokens(
      [
        'extends Node3D',
        'const MAX_SPEED := 10.0',
        '@export var from: float = 1',
        'signal hit(damage)',
        '',
        'func _ready() -> void:',
        '\tvar boat = $Ocean/Boat',
        '\tif boat == null: return',
        '\tprint(Vector3.UP, "ok") # done',
      ].join('\n'),
      'text/x-gdscript'
    )
    assert.equal(styleOf(out, 'extends'), 'keyword')
    assert.equal(styleOf(out, 'Node3D'), 'type')
    assert.equal(styleOf(out, 'MAX_SPEED'), 'atom')
    assert.equal(styleOf(out, '@export'), 'meta')
    assert.equal(styleOf(out, 'from'), undefined)
    assert.equal(styleOf(out, 'hit'), 'def')
    assert.equal(styleOf(out, '_ready'), 'def')
    assert.equal(styleOf(out, '$Ocean/Boat'), 'variable-2')
    assert.equal(styleOf(out, 'null'), 'atom')
    assert.equal(styleOf(out, 'print'), 'builtin')
    assert.equal(styleOf(out, 'Vector3'), 'builtin')
    assert.equal(styleOf(out, '"ok"'), 'string')
    assert.equal(styleOf(out, '# done'), 'comment')
  })

  it('colors Godot shaders', () => {
    const out = tokens(
      [
        'shader_type spatial;',
        '#include "res://common.gdshaderinc"',
        'uniform vec4 tint : source_color = vec4(1.0);',
        'void fragment() {',
        '\tALBEDO = texture(TEXTURE, UV).rgb * tint.rgb; // tinted',
        '}',
      ].join('\n'),
      'text/x-gdshader'
    )
    assert.equal(styleOf(out, 'shader_type'), 'keyword')
    assert.equal(styleOf(out, '#include "res://common.gdshaderinc"'), 'meta')
    assert.equal(styleOf(out, 'vec4'), 'type')
    assert.equal(styleOf(out, 'source_color'), 'atom')
    assert.equal(styleOf(out, 'fragment'), 'def')
    assert.equal(styleOf(out, 'ALBEDO'), 'atom')
    assert.equal(styleOf(out, 'texture'), 'builtin')
    assert.equal(styleOf(out, '// tinted'), 'comment')
  })

  it('colors scenes and resources, multi-line strings included', () => {
    const out = tokens(
      [
        '; Engine configuration file.',
        '[gd_scene load_steps=2 format=3 uid="uid://b1"]',
        '',
        '[node name="Ocean" type="MeshInstance3D"]',
        'transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, -2.5, 0)',
        'visible = false',
        'code = "shader_type spatial;',
        'uniform float x = 1.0;"',
        'mesh = SubResource("PlaneMesh_1")',
      ].join('\n'),
      'text/x-godot-resource'
    )
    assert.equal(styleOf(out, '; Engine configuration file.'), 'comment')
    assert.equal(styleOf(out, '[gd_scene'), 'header')
    assert.equal(styleOf(out, 'load_steps'), 'attribute')
    assert.equal(styleOf(out, '"uid://b1"'), 'string')
    assert.equal(styleOf(out, 'transform'), 'property')
    assert.equal(styleOf(out, 'Transform3D'), 'builtin')
    assert.equal(styleOf(out, '-2.5'), 'number')
    assert.equal(styleOf(out, 'false'), 'atom')
    assert.equal(styleOf(out, 'uniform float x = 1.0;"'), 'string')
    assert.equal(styleOf(out, 'mesh'), 'property')
  })
})
