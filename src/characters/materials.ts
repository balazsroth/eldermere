/** Character materials: skin with soft terminator, eyes, two-pass hair, outfits with dyes, and shared state effects. */
import { Color, DoubleSide, FrontSide, MeshDepthMaterial, MeshStandardMaterial, RGBADepthPacking, ShaderChunk, Vector2, Vector3, Vector4, type IUniform, type Material, type Texture } from 'three';

/** One per character, shared by all of its materials. */
export interface FxUniforms { [k: string]: IUniform; uChrFlash: IUniform<number>; uChrDissolve: IUniform<number>; uChrStealth: IUniform<number>; uChrFrozen: IUniform<number>; uChrBurning: IUniform<number>; uChrTime: IUniform<number>; uChrGlow: IUniform<number>; uChrHem: IUniform<Vector2>; uChrCrushC: IUniform<Vector4>; uChrCrushR: IUniform<Vector4> }
export const makeFx = (): FxUniforms => ({ uChrFlash: { value: 0 }, uChrDissolve: { value: 0 }, uChrStealth: { value: 0 }, uChrFrozen: { value: 0 }, uChrBurning: { value: 0 }, uChrTime: { value: 0 }, uChrGlow: { value: 1 }, uChrHem: { value: new Vector2(-9, -8) }, uChrCrushC: { value: new Vector4(0, 0, 0, 0) }, uChrCrushR: { value: new Vector4(1, 1, 1, 0) } });

const NOISE = /* glsl */`
float chrHash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float chrNoise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(chrHash(i),chrHash(i+vec3(1,0,0)),f.x),mix(chrHash(i+vec3(0,1,0)),chrHash(i+vec3(1,1,0)),f.x),f.y),mix(mix(chrHash(i+vec3(0,0,1)),chrHash(i+vec3(1,0,1)),f.x),mix(chrHash(i+vec3(0,1,1)),chrHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
`;
const FX_PARS = /* glsl */`uniform float uChrFlash,uChrDissolve,uChrStealth,uChrFrozen,uChrBurning,uChrTime,uChrGlow;uniform vec2 uChrHem;varying vec3 vChrBind;${NOISE}`;
/** Before lighting: dissolve and ghost patterns, frost and char on the albedo */
const FX_ALBEDO = /* glsl */`
float chrEdge=0.;
if(vChrBind.y<uChrHem.y){float n=chrNoise(vChrBind*vec3(9.,3.,9.)+vec3(0.,uChrTime*.35,0.));vec2 g=mod(gl_FragCoord.xy,4.);float b=fract(dot(floor(g),vec2(.5,.25))+.125*floor(mod(g.x+g.y,2.)));float k=(vChrBind.y-uChrHem.x)/(uChrHem.y-uChrHem.x);if(k*1.5-n*1.1+.30<b*.35+.02)discard;}
if(uChrDissolve>0.){float n=chrNoise(vChrBind*9.)*.65+chrNoise(vChrBind*27.)*.35;float d=n-uChrDissolve*1.08+.04;if(d<0.)discard;chrEdge=smoothstep(.09,.0,d);}
if(uChrStealth>0.){vec2 g=mod(gl_FragCoord.xy,4.);float b=fract(dot(floor(g),vec2(.5,.25))+.125*floor(mod(g.x+g.y,2.)));float rim=pow(1.-abs(normalize(vNormal).z),2.);if(b<uChrStealth*(.86-.55*rim))discard;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.03,.035,.05),uChrStealth*.8);}
float chrFrost=0.;if(uChrFrozen>0.){chrFrost=uChrFrozen*smoothstep(.25,.75,chrNoise(vChrBind*14.)*.6+chrNoise(vChrBind*41.)*.4+uChrFrozen*.35);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.80,.93),chrFrost*.8);}
if(uChrBurning>0.){float n=chrNoise(vChrBind*11.+vec3(0.,-uChrTime*1.4,0.));diffuseColor.rgb*=1.-.6*uChrBurning*smoothstep(.3,.8,n);}
`;
const FX_EMIT = /* glsl */`
totalEmissiveRadiance+=vec3(1.,.36,.08)*chrEdge*7.;
{float rim=pow(1.-abs(normalize(vNormal).z),2.5);totalEmissiveRadiance+=uChrFlash*vec3(1.,.82,.68)*(.35+rim*1.4);totalEmissiveRadiance+=uChrStealth*vec3(.12,.16,.30)*rim*1.6;totalEmissiveRadiance+=chrFrost*vec3(.10,.2,.3)*rim*2.;
if(uChrBurning>0.){float n=chrNoise(vChrBind*13.+vec3(0.,-uChrTime*2.2,0.))*.6+chrNoise(vChrBind*31.+vec3(0.,-uChrTime*4.,0.))*.4;totalEmissiveRadiance+=uChrBurning*vec3(2.6,.62,.10)*smoothstep(.55,.85,n)*(1.+rim*2.);}}
`;
/**
 * Out in the world by day, figures take more skylight than the scenery and a soft rim of it: with the sun behind them the side
 * towards the camera would be black. uWfx (src/world/atmo/hooks.ts) is x: world, y: crypt, z: night; night and crypt stay as they are; the studio of the character menu counts as day.
 */
const DAYFILL = /* glsl */`
#if defined(RE_IndirectDiffuse) && !defined(NO_WORLD_FX)
{float day=max(uWfx.x*(1.-uWfx.y)*(1.-uWfx.z),(1.-uWfx.x)*.9);if(day>0.){vec3 sky=irradiance+iblIrradiance;float rim=pow(1.-saturate(dot(geometryNormal,geometryViewDir)),2.5);
reflectedLight.indirectDiffuse*=1.+1.3*day;reflectedLight.indirectSpecular*=1.+1.1*day;reflectedLight.indirectDiffuse+=sky*RECIPROCAL_PI*rim*day*(.10+material.diffuseContribution*.9);}}
#endif
`;
/** Squeezes hair and ears under a hat or hood: an ellipsoid in bind space (centre, height above which it applies; radii) */
const CRUSH_PARS = /* glsl */`uniform vec4 uChrCrushC,uChrCrushR; varying float vChrCrush;`;
const CRUSH = /* glsl */`vChrCrush=0.;if(uChrCrushR.w>0.){vec3 d=(transformed-uChrCrushC.xyz)/uChrCrushR.xyz;float l=length(d);float k=smoothstep(uChrCrushC.w-.02,uChrCrushC.w+.03,transformed.y);if(l>1.){transformed=mix(transformed,uChrCrushC.xyz+d/l*uChrCrushR.xyz,k);vChrCrush=k;}}`;

/** Draws a vertex as if it lay `d` metres deeper, so that an outer layer always wins over what it covers */
const sink = (d: string) => `#include <project_vertex>\n{float d=${d};if(d>0.){vec4 q=projectionMatrix*vec4(mvPosition.xy,mvPosition.z-d,1.);gl_Position.z=q.z/q.w*gl_Position.w;}}`;
type Shader = { vertexShader: string; fragmentShader: string; uniforms: Record<string, IUniform> };
export function hook(m: Material, fx: FxUniforms, key: string, o: { uniforms?: Record<string, IUniform>; crush?: boolean; vert?: (s: string) => string; frag?: (s: string) => string } = {}): void {
  m.onBeforeCompile = (s: Shader) => {
    Object.assign(s.uniforms, fx, o.uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vChrBind;${o.crush ? CRUSH_PARS : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvChrBind=position;`).replace('#include <skinbase_vertex>', `${''}#include <skinbase_vertex>`).replace('#include <skinning_vertex>', `${o.crush ? CRUSH : ''}\n#include <skinning_vertex>`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${FX_PARS}${o.crush ? 'varying float vChrCrush;' : ''}`).replace('#include <alphatest_fragment>', `#include <alphatest_fragment>\n${FX_ALBEDO}`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${FX_EMIT}`).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${ShaderChunk.lights_pars_begin.includes('uWfx') ? DAYFILL : ''}`);
    if (o.vert) s.vertexShader = o.vert(s.vertexShader); if (o.frag) s.fragmentShader = o.frag(s.fragmentShader);
  };
  m.customProgramCacheKey = () => `eld-${key}`;
}
/** Depth material that respects dissolve and stealth (for shadows) */
export function depthFor(fx: FxUniforms, map: Texture | null, alphaTest: number, inset = 0): MeshDepthMaterial {
  const d = new MeshDepthMaterial(map ? { depthPacking: RGBADepthPacking, map, alphaTest } : { depthPacking: RGBADepthPacking });
  d.onBeforeCompile = (s: Shader) => {
    Object.assign(s.uniforms, fx); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vChrBind;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvChrBind=position;${inset ? `transformed-=normal*${inset.toFixed(4)};` : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uChrDissolve,uChrStealth;varying vec3 vChrBind;${NOISE}`).replace('#include <alphatest_fragment>', `#include <alphatest_fragment>\nif(uChrStealth>.6)discard;if(uChrDissolve>0.&&chrNoise(vChrBind*9.)*.65+chrNoise(vChrBind*27.)*.35-uChrDissolve*1.08+.04<0.)discard;`);
  };
  d.customProgramCacheKey = () => `eld-depth-${map ? 1 : 0}-${inset}`; return d;
}

const direct = (edit: (s: string) => string) => (s: string) => s.replace('#include <lights_physical_pars_fragment>', edit(ShaderChunk.lights_physical_pars_fragment));

export interface SkinTex { albedo: Texture; normal: Texture; arm: Texture; mask: Texture }
export interface SkinLook { tone: Vector3; gamma: number; hair: Color; scalp: number; stubble: number; /** 0..1: drowned flesh */ rot?: number }
export function skinMaterial(t: SkinTex, look: SkinLook, fx: FxUniforms): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ map: t.albedo, normalMap: t.normal, roughnessMap: t.arm, aoMap: t.arm, roughness: 1, metalness: 0, envMapIntensity: 1 }); m.normalScale.set(1, -1);
  const u = { tChrMask: { value: t.mask }, uChrTone: { value: look.tone }, uChrGamma: { value: look.gamma }, uChrHair: { value: look.hair }, uChrScalp: { value: look.scalp }, uChrStubble: { value: look.stubble }, uChrRot: { value: look.rot ?? 0 } }; m.userData.u = u;
  hook(m, fx, 'skin', {
    uniforms: u, crush: true, vert: (s) => s.replace('#include <project_vertex>', sink('(uChrCrushR.w>1.5?.08*smoothstep(uChrCrushC.z+.012,uChrCrushC.z-.025,position.z)*smoothstep(uChrCrushC.w-.16,uChrCrushC.w-.12,position.y):0.)')),
    frag: (s) => direct((c) => `float gChrSss=0.;vec3 gChrNg=vec3(0.,0.,1.);\n${c
      .replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', `float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 ndl3=vec3(dot(normalize(mix(geometryNormal,gChrNg,.75)),directLight.direction),dot(normalize(mix(geometryNormal,gChrNg,.4)),directLight.direction),dot(normalize(mix(geometryNormal,gChrNg,.2)),directLight.direction));
	vec3 wr=gChrSss*vec3(.52,.17,.08);vec3 sssIrr=mix(vec3(1.),pow(saturate((ndl3+wr)/(1.+wr)),1.+wr)/max(vec3(dotNL),1e-3),step(1e-3,gChrSss))*dotNL*directLight.color;
	float back=pow(saturate(dot(geometryViewDir,-normalize(directLight.direction+gChrNg*.35))),4.)*gChrSss*gChrSss;sssIrr+=directLight.color*back*vec3(.55,.12,.05)*.5;`)
      .replace('reflectedLight.directDiffuse += irradiance * diffuseBRDF', 'reflectedLight.directDiffuse += sssIrr * diffuseBRDF')
      .replace('reflectedLight.directSpecular += irradiance * specularBRDF', 'reflectedLight.directSpecular += irradiance * ( specularBRDF * .72 + gChrSss * .5 * chrGgxSoft( directLight.direction, geometryViewDir, geometryNormal, material ) )')
      .replace('void RE_Direct_Physical(', `vec3 chrGgxSoft(vec3 l,vec3 v,vec3 n,PhysicalMaterial m){m.roughness=min(1.,m.roughness*1.55);return BRDF_GGX(l,v,n,m);}\nvoid RE_Direct_Physical(`)}`)(s)
      .replace('#include <common>', '#include <common>\nuniform sampler2D tChrMask;uniform vec3 uChrTone,uChrHair;uniform float uChrGamma,uChrScalp,uChrStubble,uChrRot;')
      .replace('#include <map_fragment>', `#include <map_fragment>
	vec4 chrArm=texture2D(roughnessMap,vRoughnessMapUv);vec3 chrSkinMask=texture2D(tChrMask,vMapUv).rgb;float chrIsSkin=smoothstep(.06,.2,chrArm.b);
	{vec3 c=diffuseColor.rgb;vec3 k=pow(max(c/vec3(.62,.37,.25),vec3(.002)),vec3(uChrGamma))*uChrTone;k=mix(k,k*vec3(1.05,.72,.72),chrSkinMask.g*.35);
	{vec3 q=vChrBind;float st=chrNoise(q*vec3(520.,46.,60.))*.6+chrNoise(q*vec3(210.,30.,40.))*.4,far=smoothstep(.25,1.1,fwidth(q.x)*1150.);
	float one=mix(chrNoise(q*vec3(1150.,85.,85.))*.65+chrNoise(q*vec3(2300.,120.,120.)+7.)*.35,.5,far),m=chrSkinMask.r,hair=smoothstep(0.,1.,(m-.30)*2.1+(one-.5)*1.5*smoothstep(.02,.25,m));
	k*=1.-.30*smoothstep(.03,.55,m)*min(uChrScalp,1.);k=mix(k,uChrHair*(.26+.95*st)+k*.03,hair*uChrScalp*.97);}k=mix(k,uChrHair*.3+k*.2,chrSkinMask.b*uChrStubble);diffuseColor.rgb=mix(c,k,chrIsSkin);}
	if(uChrRot>0.){vec3 p=vChrBind;float a=chrNoise(p*13.)*.6+chrNoise(p*31.)*.4,v=abs(chrNoise(p*vec3(26.,17.,26.)+a*2.)-.5),b=chrNoise(p*7.+4.);float vein=smoothstep(.11,.0,v)*smoothstep(.40,.75,b);vec3 k=diffuseColor.rgb;float l=dot(k,vec3(.3,.59,.11));
	k=mix(k,l*vec3(.62,.74,.60),.84*uChrRot);k*=mix(vec3(1.),mix(vec3(.42,.55,.50),vec3(1.18,1.20,1.05),smoothstep(.25,.75,a)),uChrRot);k=mix(k,vec3(.030,.042,.055),vein*.42*uChrRot);k=mix(k,vec3(.035,.045,.022),smoothstep(.62,.85,b)*.55*uChrRot);k*=1.-.45*uChrRot*smoothstep(.35,.0,p.y)*step(p.y,.5);diffuseColor.rgb=mix(diffuseColor.rgb,k,uChrRot);}`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\ngChrNg=normalize(vNormal);gChrSss=chrArm.b*chrIsSkin*(1.-chrSkinMask.r*uChrScalp*.8);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.95,chrSkinMask.r*uChrScalp*.6);'),
  });
  return m;
}

/** Thin leather over the bare hand: slightly thicker, nails and pores flattened */
export function gloveMaterial(normal: Texture, color: Color, rough: number, fx: FxUniforms): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color, normalMap: normal, roughness: rough, metalness: 0 }); m.normalScale.set(0.35, -0.35);
  hook(m, fx, 'glove', { vert: (s) => s.replace('vChrBind=position;', 'vChrBind=position;transformed+=normal*.0022;'),
    frag: (s) => s.replace('#include <map_fragment>', '#include <map_fragment>\n{float n=chrNoise(vChrBind*190.)*.6+chrNoise(vChrBind*47.)*.4;diffuseColor.rgb*=.72+.56*n;}') });
  return m;
}

export function eyeMaterial(tex: Texture, iris: Color, fx: FxUniforms, glow = 0): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ map: tex, roughness: 0.06, metalness: 0, envMapIntensity: 1.15 }); const u = { uChrIris: { value: iris }, uChrEyeGlow: { value: glow } }; m.userData.u = u;
  hook(m, fx, 'eye', {
    uniforms: u,
    frag: (s) => s.replace('#include <common>', '#include <common>\nuniform vec3 uChrIris;uniform float uChrEyeGlow;')
      .replace('#include <map_fragment>', `
	vec2 chrE=vMapUv-.5;float chrR=length(chrE)/.128;vec3 chrNg=normalize(vNormal);vec3 chrV=normalize(vViewPosition);
	vec3 chrVx=normalize(dFdx(vViewPosition)*dFdy(vMapUv.y)-dFdy(vViewPosition)*dFdx(vMapUv.y));vec3 chrVy=normalize(cross(chrNg,chrVx));
	vec2 chrOff=vec2(dot(chrV,chrVx),dot(chrV,chrVy))*.018*(1.-smoothstep(.7,1.05,chrR));vec2 chrE2=chrE+chrOff*vec2(1.,1.);float chrR2=length(chrE2)/.128;
	vec3 chrSclera=texture2D(map,vec2(.25)+chrE*.48).rgb*vec3(.80,.77,.74);float chrFib=texture2D(map,vec2(.75,.25)+chrE2/.128*.235).r;
	vec3 chrIris=uChrIris*(.35+1.35*chrFib)*mix(1.25,.55,smoothstep(.35,.95,chrR2));chrIris=mix(chrIris,uChrIris*vec3(1.5,1.25,.8)*(.4+chrFib),smoothstep(.62,.36,chrR2)*.45);chrIris*=.70-.60*smoothstep(.80,1.,chrR2);
	chrIris*=smoothstep(.30,.345,chrR2);vec3 chrC=mix(chrIris,chrSclera,smoothstep(.95,1.06,chrR));chrC*=mix(1.,.45,smoothstep(.05,.30,-chrE.y*1.0+.02));diffuseColor=vec4(chrC,1.);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=uChrIris*uChrEyeGlow*(1.-smoothstep(.75,1.05,chrR))*(.3+1.4*chrFib);'),
  });
  return m;
}

/** Strand shading (two shifted lobes along the hair) on alpha cards. pass 0: solid core, pass 1: soft edges */
export function hairMaterial(tex: Texture, color: Color, fx: FxUniforms, pass: 0 | 1, o: { crush?: boolean; tip?: number; nape?: number; /** strands fade in where they leave the skin */ root?: boolean } = {}): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ map: tex, roughness: 0.7, metalness: 0, side: DoubleSide, envMapIntensity: 0.45 });
  if (pass === 0) m.alphaTest = 0.5; else { m.transparent = true; m.depthWrite = false; m.alphaTest = 0.02; }
  const u = { uChrHairCol: { value: color }, uChrTip: { value: o.tip ?? 0.25 }, uChrNape: { value: o.nape ?? -9 }, uChrRoot: { value: o.root === false ? 0 : 1 } }; m.userData.u = u;
  hook(m, fx, `hair${pass}`, {
    uniforms: u, crush: true, vert: (s) => s.replace('#include <common>', '#include <common>\nuniform float uChrNape;').replace('#include <project_vertex>', sink('.05*smoothstep(uChrNape+.02,uChrNape-.02,position.y)')),
    frag: (s) => direct((c) => `vec3 gChrHairT=vec3(0.,1.,0.);float gChrShift=0.;\n${c
      .replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', 'float rawNL=dot(geometryNormal,directLight.direction);float dotNL=saturate((rawNL+.35)/1.35);dotNL*=dotNL*.35+.65;')
      .replace('reflectedLight.directSpecular += irradiance * specularBRDF * material.multiScatteringCompensation;', `{vec3 H=normalize(directLight.direction+geometryViewDir);vec3 T1=normalize(gChrHairT+geometryNormal*(gChrShift-.12)),T2=normalize(gChrHairT+geometryNormal*(gChrShift+.10));
	float a=dot(T1,H),b=dot(T2,H);float s1=pow(sqrt(max(0.,1.-a*a)),130.),s2=pow(sqrt(max(0.,1.-b*b)),26.);float vis=saturate(rawNL*1.4+.35);
	reflectedLight.directSpecular+=directLight.color*vis*(s1*.045+s2*(material.diffuseContribution*.55+.006));}`)}`)(s)
      .replace('#include <common>', '#include <common>\nuniform vec3 uChrHairCol;uniform float uChrTip,uChrRoot;')
      .replace('#include <map_fragment>', `vec4 chrStrand=texture2D(map,vMapUv);if(uChrRoot>0.){float r0=chrNoise(vec3(vMapUv.x*1250.,vMapUv.x*90.,.5))*.30;chrStrand.a*=smoothstep(r0-.02,r0+.09,vMapUv.y);float ev=smoothstep(.0,.42,vMapUv.y);chrStrand.r=mix(.60,chrStrand.r,.25+.75*ev);chrStrand.b=mix(.86,chrStrand.b,ev);}
	{float l=chrStrand.r;vec3 c=uChrHairCol*(.30+1.15*l);c=mix(c,c*1.45+vec3(.012,.008,.004),uChrTip*chrStrand.g);c*=mix(.35,1.,chrStrand.b);diffuseColor.rgb=c;diffuseColor.a=${pass === 0 ? 'chrStrand.a' : 'chrStrand.a*1.6'};}if(chrCrushOn()>1.5&&(vChrCrush>.5||vChrBind.z<uChrCrushC.z+.012))discard;`)
      .replace('varying float vChrCrush;', 'varying float vChrCrush;uniform vec4 uChrCrushR,uChrCrushC;float chrCrushOn(){return uChrCrushR.w;}')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
	normal=normalize(vNormal);{vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition);vec2 ux=dFdx(vMapUv),uy=dFdy(vMapUv);vec3 t=px*uy.x-py*ux.x;gChrHairT=normalize(t-normal*dot(t,normal)+1e-6);gChrShift=(chrStrand.r-.5)*.42;}`),
  });
  return m;
}

export interface OutfitTex { albedo: Texture; normal: Texture; arm: Texture; mask: Texture; detail?: Texture }
/** texel: metres covered by one unit of uv, scales the weave */
export function outfitMaterial(t: OutfitTex, dyeA: Color, dyeB: Color, emissive: Color, fx: FxUniforms, texel = 3): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ map: t.albedo, normalMap: t.normal, roughnessMap: t.arm, metalnessMap: t.arm, aoMap: t.arm, roughness: 1, metalness: 1, side: DoubleSide }); m.normalScale.set(1, -1);
  const u = { tChrMask: { value: t.mask }, uChrDyeA: { value: dyeA }, uChrDyeB: { value: dyeB }, uChrEmi: { value: emissive }, tChrWeave: { value: t.detail ?? null }, uChrWeave: { value: texel / 0.115 } }; m.userData.u = u; const woven = !!t.detail;
  hook(m, fx, `outfit${woven ? 1 : 0}`, {
    uniforms: u, vert: (s) => s.replace('#include <common>', '#include <common>\nattribute float chrLayer;').replace('#include <project_vertex>', sink('chrLayer*.075')),
    frag: (s) => direct((c) => `float gChrCloth=0.;\n${c.replace('reflectedLight.directDiffuse += irradiance', '{float f=pow(1.-saturate(dot(geometryNormal,geometryViewDir)),4.);reflectedLight.directDiffuse+=directLight.color*saturate(dot(geometryNormal,directLight.direction)*.7+.3)*f*gChrCloth*(material.diffuseContribution*.9+.012);}\n	reflectedLight.directDiffuse += irradiance')}`)(s)
      .replace('#include <common>', `#include <common>\nuniform sampler2D tChrMask;uniform vec3 uChrDyeA,uChrDyeB,uChrEmi;${woven ? 'uniform sampler2D tChrWeave;uniform float uChrWeave;' : ''}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
	vec3 chrDyeMask=texture2D(tChrMask,vMapUv).rgb;{float sum=max(chrDyeMask.r+chrDyeMask.g,1e-3);vec3 dye=(uChrDyeA*chrDyeMask.r+uChrDyeB*chrDyeMask.g)/sum;diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*4.6*dye,clamp(sum,0.,1.));}
	${woven ? 'float chrWvK=smoothstep(.35,.8,chrDyeMask.r+chrDyeMask.g);vec3 chrWv=texture2D(tChrWeave,vMapUv*uChrWeave).rgb;chrWv.b=mix(.5,chrWv.b,chrWvK);diffuseColor.rgb*=.45+1.1*chrWv.b;' : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
	${woven ? 'normal=normalize(normal+(tbn[0]*(chrWv.r*2.-1.)-tbn[1]*(chrWv.g*2.-1.))*.55*chrWvK);' : ''}`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\ngChrCloth=smoothstep(.62,.85,roughnessFactor)*(1.-metalnessFactor);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=uChrEmi*smoothstep(.18,.95,chrDyeMask.b)*uChrGlow;'),
  });
  return m;
}
/** Weapons and rigid props */
export function propMaterial(t: OutfitTex, emissive: Color, fx: FxUniforms): MeshStandardMaterial { const m = outfitMaterial(t, new Color(1, 1, 1), new Color(1, 1, 1), emissive, fx); m.side = FrontSide; return m; }

/** Boulders: tiling rock, moss where rain falls on it, large-scale staining */
export function rockMaterial(t: { albedo: Texture; normal: Texture; arm: Texture }, tint: Color, moss: Color, fx: FxUniforms): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ map: t.albedo, normalMap: t.normal, roughnessMap: t.arm, aoMap: t.arm, roughness: 1, metalness: 0, color: tint.clone().multiplyScalar(3.6) }); m.normalScale.set(1.25, -1.25);
  hook(m, fx, 'rock', { uniforms: { uChrMoss: { value: moss } }, vert: (s) => s.replace('#include <common>', '#include <common>\nvarying vec3 vChrN;').replace('vChrBind=position;', 'vChrBind=position;vChrN=normal;'),
    frag: (s) => s.replace('#include <common>', '#include <common>\nuniform vec3 uChrMoss;varying vec3 vChrN;float chrMoss=0.;')
      .replace('#include <map_fragment>', `#include <map_fragment>
	{float a=chrNoise(vChrBind*5.),b=chrNoise(vChrBind*17.),c=chrNoise(vChrBind*70.);float l=dot(diffuseColor.rgb,vec3(.3,.59,.11));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(l),.35)*(.62+.62*a)*(.85+.3*b);chrMoss=smoothstep(.42,.80,vChrN.y*.62+a*.38+b*.28-.10+(c-.5)*.25);
	diffuseColor.rgb=mix(diffuseColor.rgb,uChrMoss*(.55+.9*c)*(.7+.6*b),chrMoss);diffuseColor.rgb*=mix(1.,.55,smoothstep(.2,-.9,vChrN.y));}`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{float e=.004;vec3 p=vChrBind*70.;vec3 g=vec3(chrNoise(p+vec3(.3,0.,0.)),chrNoise(p+vec3(0.,.3,0.)),chrNoise(p+vec3(0.,0.,.3)))-chrNoise(p);normal=normalize(normal+g*1.4*chrMoss);}')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.95,chrMoss);') });
  return m;
}
/** Light that pulses slowly in carved signs and eyes */
export function glowMaterial(color: Color, fx: FxUniforms): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0x050505, roughness: 0.6 }); hook(m, fx, 'glow', { uniforms: { uChrEmi: { value: color } }, frag: (s) => s.replace('#include <common>', '#include <common>\nuniform vec3 uChrEmi;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=uChrEmi*uChrGlow*(.75+.35*sin(uChrTime*1.6+vChrBind.y*5.));') }); return m;
}
