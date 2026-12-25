/**
 * Texture compression on the graphics card while loading. The files stay small WebP images; in memory a texture takes
 * a quarter of its raw size. Colour uses BC7 (mode 6), normal maps BC5, packed surface data BC3. Machines without
 * these formats keep plain textures.
 */
import {
  ExternalTexture, NoColorSpace, RED_GREEN_RGTC2_Format, RGBAFormat, RepeatWrapping, SRGBColorSpace, Texture, type WebGLRenderer,
} from 'three';

/** colour: rgb + alpha; normal: tangent space, x and y only; data: any rgb(a); nra: normal.x in alpha, normal.y in green, roughness red, occlusion blue. */
export type TexRole = 'colour' | 'normal' | 'data' | 'nra';

const VS = `#version 300 es
void main() { gl_Position = vec4( gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0 ); }`;

const FS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D src; uniform ivec4 cfg; // level, mode (0 BC7, 1 BC5, 2 BC3), encode as sRGB, unused
uniform ivec2 dim; out uvec4 o; vec4 px[ 16 ];
vec3 toSrgb( vec3 c ) { return mix( 12.92 * c, 1.055 * pow( max( c, vec3( 1e-6 ) ), vec3( 1.0 / 2.4 ) ) - 0.055, step( vec3( 0.0031308 ), c ) ); }
/** Main direction of the sixteen points. */
vec4 axis( vec4 mean ) {
	mat4 C = mat4( 0.0 ); vec4 lo = px[ 0 ], hi = px[ 0 ];
	for ( int i = 0; i < 16; i ++ ) { vec4 d = px[ i ] - mean; C += outerProduct( d, d ); lo = min( lo, px[ i ] ); hi = max( hi, px[ i ] ); }
	vec4 v = hi - lo; float best = -1.0; for ( int i = 0; i < 4; i ++ ) if ( C[ i ][ i ] > best ) { best = C[ i ][ i ]; v = C[ i ]; }
	for ( int i = 0; i < 5; i ++ ) { v = C * v; v /= max( 1e-6, max( max( abs( v.x ), abs( v.y ) ), max( abs( v.z ), abs( v.w ) ) ) ); }
	float l = length( v ); return l < 1e-4 ? vec4( 0.5 ) : v / l;
}
/** End points on that line, then one least-squares step for n levels. */
void ends( float n, out vec4 e0, out vec4 e1 ) {
	vec4 mean = vec4( 0.0 ); for ( int i = 0; i < 16; i ++ ) mean += px[ i ]; mean /= 16.0; vec4 v = axis( mean ); float a = 1e9, b = -1e9;
	for ( int i = 0; i < 16; i ++ ) { float t = dot( px[ i ] - mean, v ); a = min( a, t ); b = max( b, t ); }
	e0 = mean + v * a; e1 = mean + v * b; float len = max( b - a, 1e-4 ), aa = 0.0, ab = 0.0, bb = 0.0; vec4 x = vec4( 0.0 ), y = vec4( 0.0 );
	for ( int i = 0; i < 16; i ++ ) { float w = floor( clamp( ( dot( px[ i ] - mean, v ) - a ) / len, 0.0, 1.0 ) * n + 0.5 ) / n, u = 1.0 - w; aa += u * u; ab += u * w; bb += w * w; x += u * px[ i ]; y += w * px[ i ]; }
	float det = aa * bb - ab * ab; if ( b - a > 0.5 && det > 1e-3 ) { e0 = ( bb * x - ab * y ) / det; e1 = ( aa * y - ab * x ) / det; }
	e0 = clamp( e0, 0.0, 255.0 ); e1 = clamp( e1, 0.0, 255.0 );
}
uvec4 quant( vec4 e, bool solid, out uint p, out vec4 rec ) {
	vec4 q0 = clamp( floor( e * 0.5 + 0.5 ), 0.0, 127.0 ), q1 = clamp( floor( ( e - 1.0 ) * 0.5 + 0.5 ), 0.0, 127.0 ), d0 = q0 * 2.0 - e, d1 = q1 * 2.0 + 1.0 - e;
	bool one = solid || dot( d1, d1 ) < dot( d0, d0 ); p = one ? 1u : 0u; rec = one ? q1 * 2.0 + 1.0 : q0 * 2.0; return uvec4( one ? q1 : q0 );
}
uvec4 bc7() {
	vec4 e0, e1; ends( 15.0, e0, e1 ); float am = 255.0; for ( int i = 0; i < 16; i ++ ) am = min( am, px[ i ].a ); bool solid = am > 254.5;
	uint p0, p1; vec4 r0, r1; uvec4 a = quant( e0, solid, p0, r0 ), b = quant( e1, solid, p1, r1 ); vec4 d = r1 - r0; float l = max( dot( d, d ), 1e-4 ); uint k[ 16 ];
	for ( int i = 0; i < 16; i ++ ) k[ i ] = uint( clamp( dot( px[ i ] - r0, d ) / l, 0.0, 1.0 ) * 15.0 + 0.5 );
	if ( k[ 0 ] > 7u ) { uvec4 t = a; a = b; b = t; uint q = p0; p0 = p1; p1 = q; for ( int i = 0; i < 16; i ++ ) k[ i ] = 15u - k[ i ]; }
	uvec4 w = uvec4( 0x40u | a.r << 7 | b.r << 14 | a.g << 21 | b.g << 28, b.g >> 4 | a.b << 3 | b.b << 10 | a.a << 17 | b.a << 24 | p0 << 31, p1 | k[ 0 ] << 1, 0u );
	for ( int i = 1; i < 8; i ++ ) w.z |= k[ i ] << ( 4 * i ); for ( int i = 8; i < 16; i ++ ) w.w |= k[ i ] << ( 4 * ( i - 8 ) ); return w;
}
uvec2 bc4( int c ) {
	float lo = 255.0, hi = 0.0; for ( int i = 0; i < 16; i ++ ) { lo = min( lo, px[ i ][ c ] ); hi = max( hi, px[ i ][ c ] ); }
	uint a = uint( hi + 0.5 ), b = uint( lo + 0.5 ), l = 0u, h = 0u; if ( a == b ) return uvec2( a | b << 8, 0u );
	for ( int i = 0; i < 16; i ++ ) { uint k = uint( clamp( ( float( a ) - px[ i ][ c ] ) / float( a - b ), 0.0, 1.0 ) * 7.0 + 0.5 ), q = k == 0u ? 0u : k == 7u ? 1u : k + 1u; if ( i < 8 ) l |= q << ( 3 * i ); else h |= q << ( 3 * ( i - 8 ) ); }
	return uvec2( a | b << 8 | ( l & 0xffffu ) << 16, l >> 16 | h << 8 );
}
uvec2 bc1() {
	const vec4 W = vec4( 0.6, 1.0, 0.5, 0.0 ); // green carries a normal component and matters most
	for ( int i = 0; i < 16; i ++ ) px[ i ] *= W; vec4 e0, e1; ends( 3.0, e0, e1 ); const vec3 S = vec3( 31.0, 63.0, 31.0 ) / 255.0;
	uvec3 a = uvec3( clamp( e0.rgb / W.rgb, 0.0, 255.0 ) * S + 0.5 ), b = uvec3( clamp( e1.rgb / W.rgb, 0.0, 255.0 ) * S + 0.5 ); vec3 r0 = vec3( a ) / S * W.rgb, d = vec3( b ) / S * W.rgb - r0; float l = max( dot( d, d ), 1e-4 ); uint w = 0u;
	for ( int i = 0; i < 16; i ++ ) { uint k = uint( clamp( dot( px[ i ].rgb - r0, d ) / l, 0.0, 1.0 ) * 3.0 + 0.5 ); w |= ( k == 0u ? 0u : k == 3u ? 1u : k + 1u ) << ( 2 * i ); }
	return uvec2( ( a.r << 11 | a.g << 5 | a.b ) | ( b.r << 11 | b.g << 5 | b.b ) << 16, w );
}
void main() {
	ivec2 b = ivec2( gl_FragCoord.xy ) * 4; for ( int i = 0; i < 16; i ++ ) { vec4 c = texelFetch( src, min( b + ivec2( i & 3, i >> 2 ), dim - 1 ), cfg.x ); if ( cfg.z == 1 ) c.rgb = toSrgb( c.rgb ); px[ i ] = c * 255.0; }
	if ( cfg.y == 0 ) o = bc7(); else if ( cfg.y == 1 ) o = uvec4( bc4( 0 ), bc4( 1 ) ); else { uvec2 a = bc4( 3 ); o = uvec4( a, bc1() ); }
}`;

const BC7 = 0x8e8c, BC7_SRGB = 0x8e8d, BC5 = 0x8dbd, BC3 = 0x83f3;

class Encoder {
  private prog: WebGLProgram; private uCfg: WebGLUniformLocation | null; private uDim: WebGLUniformLocation | null; private vao: WebGLVertexArrayObject; private fb: WebGLFramebuffer; private pbo: WebGLBuffer;
  constructor(private gl: WebGL2RenderingContext) {
    const mk = (t: number, s: string) => { const h = gl.createShader(t)!; gl.shaderSource(h, s); gl.compileShader(h); return h; }; const p = (this.prog = gl.createProgram()!); gl.attachShader(p, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('texture encoder: ' + (gl.getProgramInfoLog(p) ?? ''));
    this.uCfg = gl.getUniformLocation(p, 'cfg'); this.uDim = gl.getUniformLocation(p, 'dim'); this.vao = gl.createVertexArray()!; this.fb = gl.createFramebuffer()!; this.pbo = gl.createBuffer()!;
  }
  /** Compresses levels `skip`.. of `src` into level 0.. of `dst`. Leaves the GL state dirty. */
  run(src: WebGLTexture, w: number, h: number, dst: WebGLTexture, target: number, layer: number, role: TexRole, srgb: boolean, skip: number): void {
    const gl = this.gl, fmt = format(role, srgb), mode = role === 'normal' ? 1 : role === 'nra' ? 2 : 0;
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST); gl.colorMask(true, true, true, true); gl.useProgram(this.prog); gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE1); const rt = gl.createTexture()!; const lw = Math.max(1, w >> skip), lh = Math.max(1, h >> skip); gl.bindTexture(gl.TEXTURE_2D, rt); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, (lw + 3) >> 2, (lh + 3) >> 2); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, rt, 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0); gl.pixelStorei(gl.PACK_ALIGNMENT, 4);
    const n = levels(lw, lh);
    for (let l = 0; l < n; l++) {
      const mw = Math.max(1, lw >> l), mh = Math.max(1, lh >> l), bw = (mw + 3) >> 2, bh = (mh + 3) >> 2, size = bw * bh * 16;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src); gl.viewport(0, 0, bw, bh); gl.uniform4i(this.uCfg, l + skip, mode, srgb ? 1 : 0, 0); gl.uniform2i(this.uDim, mw, mh); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, size, gl.STREAM_COPY); gl.readPixels(0, 0, bw, bh, gl.RGBA_INTEGER, gl.UNSIGNED_INT, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, this.pbo); gl.bindTexture(target, dst);
      if (target === gl.TEXTURE_2D) gl.compressedTexSubImage2D(target, l, 0, 0, mw, mh, fmt, size, 0); else gl.compressedTexSubImage3D(target, l, 0, 0, layer, mw, mh, 1, fmt, size, 0);
      gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
    }
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null); gl.deleteTexture(rt);
  }
}
const levels = (w: number, h: number): number => Math.floor(Math.log2(Math.max(w, h))) + 1;
const format = (role: TexRole, srgb: boolean): number => (role === 'normal' ? BC5 : role === 'nra' ? BC3 : srgb ? BC7_SRGB : BC7);

const encoders = new WeakMap<WebGLRenderer, Encoder | null>();
function encoder(r: WebGLRenderer): Encoder | null {
  let e = encoders.get(r); if (e !== undefined) return e; e = null;
  const gl = r.getContext() as WebGL2RenderingContext, q = globalThis.location?.search ?? '', dbg = gl.getExtension('WEBGL_debug_renderer_info');
  // software renderers unpack compressed textures again and only lose memory; ?bc forces it for tests
  const off = !/[?&]bc\b/.test(q) && (/[?&]nobc\b/.test(q) || /swiftshader|llvmpipe|software/i.test(String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER))));
  if (!off && ['EXT_texture_compression_bptc', 'EXT_texture_compression_rgtc', 'WEBGL_compressed_texture_s3tc'].every((x) => !!gl.getExtension(x))) { try { e = new Encoder(gl); } catch (x) { console.warn('[world]', String(x).slice(0, 300)); } }
  encoders.set(r, e); return e;
}
export const canCompress = (r: WebGLRenderer): boolean => !!encoder(r);

function storage(r: WebGLRenderer, role: TexRole, srgb: boolean, w: number, h: number, layers: number, aniso: number, raw = 0, made?: WebGLTexture): { gl: WebGL2RenderingContext; tex: WebGLTexture; target: number; out: ExternalTexture } {
  const gl = r.getContext() as WebGL2RenderingContext, target = layers ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, tex = made ?? gl.createTexture()!; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(target, tex);
  if (made) { /* storage exists */ } else if (layers) gl.texStorage3D(target, levels(w, h), raw || format(role, srgb), w, h, layers); else gl.texStorage2D(target, levels(w, h), raw || format(role, srgb), w, h);
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR); const x = gl.getExtension('EXT_texture_filter_anisotropic'); if (x && aniso > 1) gl.texParameterf(target, x.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(aniso, r.capabilities.getMaxAnisotropy()));
  const out = new ExternalTexture(tex); out.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; out.format = (role === 'normal' && !raw ? RED_GREEN_RGTC2_Format : RGBAFormat) as typeof out.format; out.anisotropy = aniso; out.addEventListener('dispose', () => gl.deleteTexture(tex)); return { gl, tex, target, out };
}
/** Raw GL calls bypass three's cache of the GL state: forget it and go back to the target that was bound. */
function clean(r: WebGLRenderer, f: () => void): void { const t = r.getRenderTarget(), a = r.getActiveCubeFace(), b = r.getActiveMipmapLevel(); f(); r.resetState(); r.setRenderTarget(t, a, b); }

/** Empty compressed texture array, filled layer by layer from raw RGBA8 textures that have mipmaps. */
export class LayerArray {
  readonly texture: Texture; private s: ReturnType<typeof storage>;
  constructor(private r: WebGLRenderer, private role: TexRole, private srgb: boolean, private size: number, layers: number, aniso: number) { let s!: ReturnType<typeof storage>; clean(r, () => { s = storage(r, role, srgb, size, size, layers, aniso); if (role === 'nra' || role === 'colour') { s.gl.texParameteri(s.target, s.gl.TEXTURE_WRAP_S, s.gl.REPEAT); s.gl.texParameteri(s.target, s.gl.TEXTURE_WRAP_T, s.gl.REPEAT); } }); this.s = s; this.texture = s.out; }
  /** `src` belongs to three and holds RGBA8 or SRGB8_ALPHA8 with a full mip chain. */
  fill(layer: number, src: Texture): void { const raw = (this.r.properties.get(src) as { __webglTexture?: WebGLTexture }).__webglTexture; if (!raw) return; clean(this.r, () => encoder(this.r)!.run(raw, this.size, this.size, this.s.tex, this.s.target, layer, this.role, this.srgb, 0)); }
}

/** Copy of a freshly decoded image on the graphics card, compressed where possible and at most `max` pixels wide. Frees the decoded image. */
export function compact(r: WebGLRenderer, t: Texture, role: TexRole, max: number, aniso = 4): Texture {
  const img = t.image as ImageBitmap | null; if (!img?.width) return t; const w = img.width, h = img.height, srgb = role === 'colour', enc = w % 4 || h % 4 ? null : encoder(r); let skip = 0; while (Math.max(w, h) >> skip > max) skip++;
  let out!: ExternalTexture;
  clean(r, () => {
    const gl = r.getContext() as WebGL2RenderingContext, T = gl.TEXTURE_2D, src = gl.createTexture()!, raw = srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, W = w >> skip, H = h >> skip;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(T, src); gl.texStorage2D(T, levels(w, h), raw, w, h); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(T, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(T); gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_NEAREST);
    const s = storage(r, role, srgb, W, H, 0, aniso, enc ? 0 : raw, enc || skip ? undefined : src), wrap = (v: number) => (v === RepeatWrapping ? gl.REPEAT : v === 1002 ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE); gl.texParameteri(T, gl.TEXTURE_WRAP_S, wrap(t.wrapS)); gl.texParameteri(T, gl.TEXTURE_WRAP_T, wrap(t.wrapT)); out = s.out;
    if (enc) enc.run(src, w, h, s.tex, T, 0, role, srgb, skip);
    else if (skip) {
      const a = gl.createFramebuffer(), b = gl.createFramebuffer(); gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, a); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, b);
      for (let l = 0, n = levels(W, H); l < n; l++) { const x = Math.max(1, W >> l), y = Math.max(1, H >> l); gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, T, src, l + skip); gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, T, s.tex, l); gl.blitFramebuffer(0, 0, x, y, 0, 0, x, y, gl.COLOR_BUFFER_BIT, gl.NEAREST); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(a); gl.deleteFramebuffer(b);
    }
    if (s.tex !== src) gl.deleteTexture(src);
  });
  out.name = t.name; out.wrapS = t.wrapS; out.wrapT = t.wrapT; out.flipY = false; out.userData = { ...t.userData, w: W0(w, skip), h: W0(h, skip) }; img.close?.(); t.dispose(); return out;
}
const W0 = (v: number, skip: number): number => v >> skip;
