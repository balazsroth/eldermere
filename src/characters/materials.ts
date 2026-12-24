/** Character materials: skin with soft terminator, eyes, two-pass hair, outfits with dyes, and shared state effects. */
import { Color, DoubleSide, FrontSide, MeshDepthMaterial, MeshStandardMaterial, RGBADepthPacking, ShaderChunk, Vector3, Vector4, type IUniform, type Material, type Texture } from 'three';

/** One per character, shared by all of its materials. */
export interface FxUniforms { [k: string]: IUniform; uFlash: IUniform<number>; uDissolve: IUniform<number>; uStealth: IUniform<number>; uFrozen: IUniform<number>; uBurning: IUniform<number>; uTime: IUniform<number>; uGlow: IUniform<number>; uCrushC: IUniform<Vector4>; uCrushR: IUniform<Vector4> }
export const makeFx = (): FxUniforms => ({ uFlash: { value: 0 }, uDissolve: { value: 0 }, uStealth: { value: 0 }, uFrozen: { value: 0 }, uBurning: { value: 0 }, uTime: { value: 0 }, uGlow: { value: 1 }, uCrushC: { value: new Vector4(0, 0, 0, 0) }, uCrushR: { value: new Vector4(1, 1, 1, 0) } });

const NOISE = /* glsl */`
float ehash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float enoise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(ehash(i),ehash(i+vec3(1,0,0)),f.x),mix(ehash(i+vec3(0,1,0)),ehash(i+vec3(1,1,0)),f.x),f.y),mix(mix(ehash(i+vec3(0,0,1)),ehash(i+vec3(1,0,1)),f.x),mix(ehash(i+vec3(0,1,1)),ehash(i+vec3(1,1,1)),f.x),f.y),f.z);}
`;
const FX_PARS = /* glsl */`uniform float uFlash,uDissolve,uStealth,uFrozen,uBurning,uTime,uGlow; varying vec3 vBindPos;${NOISE}`;
/** Before lighting: dissolve and ghost patterns, frost and char on the albedo */
const FX_ALBEDO = /* glsl */`
float fxEdge=0.;
if(uDissolve>0.){float n=enoise(vBindPos*9.)*.65+enoise(vBindPos*27.)*.35;float d=n-uDissolve*1.08+.04;if(d<0.)discard;fxEdge=smoothstep(.09,.0,d);}
if(uStealth>0.){vec2 g=mod(gl_FragCoord.xy,4.);float b=fract(dot(floor(g),vec2(.5,.25))+.125*floor(mod(g.x+g.y,2.)));float rim=pow(1.-abs(normalize(vNormal).z),2.);if(b<uStealth*(.86-.55*rim))discard;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.03,.035,.05),uStealth*.8);}
float fxFrost=0.;if(uFrozen>0.){fxFrost=uFrozen*smoothstep(.25,.75,enoise(vBindPos*14.)*.6+enoise(vBindPos*41.)*.4+uFrozen*.35);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.80,.93),fxFrost*.8);}
if(uBurning>0.){float n=enoise(vBindPos*11.+vec3(0.,-uTime*1.4,0.));diffuseColor.rgb*=1.-.6*uBurning*smoothstep(.3,.8,n);}
`;
const FX_EMIT = /* glsl */`
totalEmissiveRadiance+=vec3(1.,.36,.08)*fxEdge*7.;
{float rim=pow(1.-abs(normalize(vNormal).z),2.5);totalEmissiveRadiance+=uFlash*vec3(1.,.82,.68)*(.35+rim*1.4);totalEmissiveRadiance+=uStealth*vec3(.12,.16,.30)*rim*1.6;totalEmissiveRadiance+=fxFrost*vec3(.10,.2,.3)*rim*2.;
if(uBurning>0.){float n=enoise(vBindPos*13.+vec3(0.,-uTime*2.2,0.))*.6+enoise(vBindPos*31.+vec3(0.,-uTime*4.,0.))*.4;totalEmissiveRadiance+=uBurning*vec3(2.6,.62,.10)*smoothstep(.55,.85,n)*(1.+rim*2.);}}
`;
/** Squeezes hair and ears under a hat or hood: an ellipsoid in bind space (centre, height above which it applies; radii) */
const CRUSH_PARS = /* glsl */`uniform vec4 uCrushC,uCrushR; varying float vCrush;`;
const CRUSH = /* glsl */`vCrush=0.;if(uCrushR.w>0.){vec3 d=(transformed-uCrushC.xyz)/uCrushR.xyz;float l=length(d);float k=smoothstep(uCrushC.w-.02,uCrushC.w+.03,transformed.y);if(l>1.){transformed=mix(transformed,uCrushC.xyz+d/l*uCrushR.xyz,k);vCrush=k;}}`;

type Shader = { vertexShader: string; fragmentShader: string; uniforms: Record<string, IUniform> };
export function hook(m: Material, fx: FxUniforms, key: string, o: { uniforms?: Record<string, IUniform>; crush?: boolean; vert?: (s: string) => string; frag?: (s: string) => string } = {}): void {
  m.onBeforeCompile = (s: Shader) => {
    Object.assign(s.uniforms, fx, o.uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vBindPos;${o.crush ? CRUSH_PARS : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvBindPos=position;`).replace('#include <skinbase_vertex>', `${''}#include <skinbase_vertex>`).replace('#include <skinning_vertex>', `${o.crush ? CRUSH : ''}\n#include <skinning_vertex>`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${FX_PARS}${o.crush ? 'varying float vCrush;' : ''}`).replace('#include <alphatest_fragment>', `#include <alphatest_fragment>\n${FX_ALBEDO}`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${FX_EMIT}`);
    if (o.vert) s.vertexShader = o.vert(s.vertexShader); if (o.frag) s.fragmentShader = o.frag(s.fragmentShader);
  };
  m.customProgramCacheKey = () => `eld-${key}`;
}
/** Depth material that respects dissolve and stealth (for shadows) */
export function depthFor(fx: FxUniforms, map: Texture | null, alphaTest: number): MeshDepthMaterial {
  const d = new MeshDepthMaterial(map ? { depthPacking: RGBADepthPacking, map, alphaTest } : { depthPacking: RGBADepthPacking });
  d.onBeforeCompile = (s: Shader) => {
    Object.assign(s.uniforms, fx); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBindPos;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBindPos=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uDissolve,uStealth;varying vec3 vBindPos;${NOISE}`).replace('#include <alphatest_fragment>', `#include <alphatest_fragment>\nif(uStealth>.6)discard;if(uDissolve>0.&&enoise(vBindPos*9.)*.65+enoise(vBindPos*27.)*.35-uDissolve*1.08+.04<0.)discard;`);
  };
  d.customProgramCacheKey = () => `eld-depth-${map ? 1 : 0}`; return d;
}

const direct = (edit: (s: string) => string) => (s: string) => s.replace('#include <lights_physical_pars_fragment>', edit(ShaderChunk.lights_physical_pars_fragment));

export interface SkinTex { albedo: Texture; normal: Texture; arm: Texture; mask: Texture }
export interface SkinLook { tone: Vector3; gamma: number; hair: Color; scalp: number; stubble: number }
export function skinMaterial(t: SkinTex, look: SkinLook, fx: FxUniforms): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ map: t.albedo, normalMap: t.normal, roughnessMap: t.arm, aoMap: t.arm, roughness: 1, metalness: 0, envMapIntensity: 1 }); m.normalScale.set(1, -1);
  const u = { tMask: { value: t.mask }, uTone: { value: look.tone }, uGamma: { value: look.gamma }, uHair: { value: look.hair }, uScalp: { value: look.scalp }, uStubble: { value: look.stubble } }; m.userData.u = u;
  hook(m, fx, 'skin', {
    uniforms: u, crush: true,
    frag: (s) => direct((c) => `float gSss=0.;vec3 gNg=vec3(0.,0.,1.);\n${c
      .replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', `float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 ndl3=vec3(dot(normalize(mix(geometryNormal,gNg,.75)),directLight.direction),dot(normalize(mix(geometryNormal,gNg,.4)),directLight.direction),dot(normalize(mix(geometryNormal,gNg,.2)),directLight.direction));
	vec3 wr=gSss*vec3(.52,.17,.08);vec3 sssIrr=mix(vec3(1.),pow(saturate((ndl3+wr)/(1.+wr)),1.+wr)/max(vec3(dotNL),1e-3),step(1e-3,gSss))*dotNL*directLight.color;
	float back=pow(saturate(dot(geometryViewDir,-normalize(directLight.direction+gNg*.35))),4.)*gSss*gSss;sssIrr+=directLight.color*back*vec3(.55,.12,.05)*.5;`)
      .replace('reflectedLight.directDiffuse += irradiance * diffuseBRDF', 'reflectedLight.directDiffuse += sssIrr * diffuseBRDF')
      .replace('reflectedLight.directSpecular += irradiance * specularBRDF', 'reflectedLight.directSpecular += irradiance * ( specularBRDF * .72 + gSss * .5 * BRDF_GGX_soft( directLight.direction, geometryViewDir, geometryNormal, material ) )')
      .replace('void RE_Direct_Physical(', `vec3 BRDF_GGX_soft(vec3 l,vec3 v,vec3 n,PhysicalMaterial m){m.roughness=min(1.,m.roughness*1.55);return BRDF_GGX(l,v,n,m);}\nvoid RE_Direct_Physical(`)}`)(s)
      .replace('#include <common>', '#include <common>\nuniform sampler2D tMask;uniform vec3 uTone,uHair;uniform float uGamma,uScalp,uStubble;')
      .replace('#include <map_fragment>', `#include <map_fragment>
	vec4 sArm=texture2D(roughnessMap,vRoughnessMapUv);vec3 sMask=texture2D(tMask,vMapUv).rgb;float isSkin=smoothstep(.06,.2,sArm.b);
	{vec3 c=diffuseColor.rgb;vec3 k=pow(max(c/vec3(.62,.37,.25),vec3(.002)),vec3(uGamma))*uTone;k=mix(k,k*vec3(1.05,.72,.72),sMask.g*.35);
	k=mix(k,uHair*.34+k*.10,sMask.r*uScalp*.93);k=mix(k,uHair*.3+k*.2,sMask.b*uStubble);diffuseColor.rgb=mix(c,k,isSkin);}`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\ngNg=normalize(vNormal);gSss=sArm.b*isSkin*(1.-sMask.r*uScalp*.8);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.95,sMask.r*uScalp*.6);'),
  });
  return m;
}

export function eyeMaterial(tex: Texture, iris: Color, fx: FxUniforms, glow = 0): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ map: tex, roughness: 0.06, metalness: 0, envMapIntensity: 1.15 }); const u = { uIris: { value: iris }, uEyeGlow: { value: glow } }; m.userData.u = u;
  hook(m, fx, 'eye', {
    uniforms: u,
    frag: (s) => s.replace('#include <common>', '#include <common>\nuniform vec3 uIris;uniform float uEyeGlow;')
      .replace('#include <map_fragment>', `
	vec2 e=vMapUv-.5;float r=length(e)/.128;vec3 Ng=normalize(vNormal);vec3 V=normalize(vViewPosition);
	vec3 vx=normalize(dFdx(vViewPosition)*dFdy(vMapUv.y)-dFdy(vViewPosition)*dFdx(vMapUv.y));vec3 vy=normalize(cross(Ng,vx));
	vec2 off=vec2(dot(V,vx),dot(V,vy))*.018*(1.-smoothstep(.7,1.05,r));vec2 e2=e+off*vec2(1.,1.);float r2=length(e2)/.128;
	vec3 sclera=texture2D(map,vec2(.25)+e*.48).rgb*vec3(.80,.77,.74);float fib=texture2D(map,vec2(.75,.25)+e2/.128*.235).r;
	vec3 iris=uIris*(.35+1.35*fib)*mix(1.25,.55,smoothstep(.35,.95,r2));iris=mix(iris,uIris*vec3(1.5,1.25,.8)*(.4+fib),smoothstep(.62,.36,r2)*.45);iris*=1.-.85*smoothstep(.80,1.,r2);
	iris*=smoothstep(.30,.345,r2);vec3 c=mix(iris,sclera,smoothstep(.95,1.06,r));c*=mix(1.,.45,smoothstep(.05,.30,-e.y*1.0+.02));diffuseColor=vec4(c,1.);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=uIris*uEyeGlow*(1.-smoothstep(.75,1.05,r))*(.3+1.4*fib);'),
  });
  return m;
}

/** Strand shading (two shifted lobes along the hair) on alpha cards. pass 0: solid core, pass 1: soft edges */
export function hairMaterial(tex: Texture, color: Color, fx: FxUniforms, pass: 0 | 1, o: { crush?: boolean; tip?: number } = {}): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0, side: DoubleSide, envMapIntensity: 0.55 });
  if (pass === 0) m.alphaTest = 0.5; else { m.transparent = true; m.depthWrite = false; m.alphaTest = 0.02; }
  const u = { uHairCol: { value: color }, uTip: { value: o.tip ?? 0.25 } }; m.userData.u = u;
  hook(m, fx, `hair${pass}`, {
    uniforms: u, crush: true,
    frag: (s) => direct((c) => `vec3 gHairT=vec3(0.,1.,0.);float gShift=0.;\n${c
      .replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', 'float rawNL=dot(geometryNormal,directLight.direction);float dotNL=saturate((rawNL+.35)/1.35);dotNL*=dotNL*.35+.65;')
      .replace('reflectedLight.directSpecular += irradiance * specularBRDF * material.multiScatteringCompensation;', `{vec3 H=normalize(directLight.direction+geometryViewDir);vec3 T1=normalize(gHairT+geometryNormal*(gShift-.12)),T2=normalize(gHairT+geometryNormal*(gShift+.10));
	float a=dot(T1,H),b=dot(T2,H);float s1=pow(sqrt(max(0.,1.-a*a)),130.),s2=pow(sqrt(max(0.,1.-b*b)),26.);float vis=saturate(rawNL*1.4+.35);
	reflectedLight.directSpecular+=directLight.color*vis*(s1*.045+s2*(material.diffuseContribution*.55+.006));}`)}`)(s)
      .replace('#include <common>', '#include <common>\nuniform vec3 uHairCol;uniform float uTip;')
      .replace('#include <map_fragment>', `vec4 hT=texture2D(map,vMapUv);${pass === 0 ? '' : 'if(hT.a>.5)discard;'}
	{float l=hT.r;vec3 c=uHairCol*(.30+1.15*l);c=mix(c,c*1.45+vec3(.012,.008,.004),uTip*hT.g);c*=mix(.35,1.,hT.b);diffuseColor.rgb=c;diffuseColor.a=${pass === 0 ? 'hT.a' : 'hT.a*1.6'};}if(vCrush>.5&&uCrushR_w()>1.5)discard;`)
      .replace('varying float vCrush;', 'varying float vCrush;uniform vec4 uCrushR;float uCrushR_w(){return uCrushR.w;}')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
	{vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition);vec2 ux=dFdx(vMapUv),uy=dFdy(vMapUv);vec3 t=px*uy.x-py*ux.x;gHairT=normalize(t-normal*dot(t,normal)+1e-6);gShift=(hT.r-.5)*.42;}`),
  });
  return m;
}

export interface OutfitTex { albedo: Texture; normal: Texture; arm: Texture; mask: Texture; detail?: Texture }
/** texel: metres covered by one unit of uv, scales the weave */
export function outfitMaterial(t: OutfitTex, dyeA: Color, dyeB: Color, emissive: Color, fx: FxUniforms, texel = 3): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ map: t.albedo, normalMap: t.normal, roughnessMap: t.arm, metalnessMap: t.arm, aoMap: t.arm, roughness: 1, metalness: 1, side: DoubleSide }); m.normalScale.set(1, -1);
  const u = { tMask: { value: t.mask }, uDyeA: { value: dyeA }, uDyeB: { value: dyeB }, uEmi: { value: emissive }, tWeave: { value: t.detail ?? null }, uWeave: { value: texel / 0.115 } }; m.userData.u = u; const wv = !!t.detail;
  hook(m, fx, `outfit${wv ? 1 : 0}`, {
    uniforms: u,
    frag: (s) => direct((c) => `float gCloth=0.;\n${c.replace('reflectedLight.directDiffuse += irradiance', '{float f=pow(1.-saturate(dot(geometryNormal,geometryViewDir)),4.);reflectedLight.directDiffuse+=directLight.color*saturate(dot(geometryNormal,directLight.direction)*.7+.3)*f*gCloth*(material.diffuseContribution*.9+.012);}\n	reflectedLight.directDiffuse += irradiance')}`)(s)
      .replace('#include <common>', `#include <common>\nuniform sampler2D tMask;uniform vec3 uDyeA,uDyeB,uEmi;${wv ? 'uniform sampler2D tWeave;uniform float uWeave;' : ''}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
	vec3 oM=texture2D(tMask,vMapUv).rgb;{float sum=max(oM.r+oM.g,1e-3);vec3 dye=(uDyeA*oM.r+uDyeB*oM.g)/sum;diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*4.6*dye,clamp(sum,0.,1.));}
	${wv ? 'float wvK=smoothstep(.35,.8,oM.r+oM.g);vec3 wv=texture2D(tWeave,vMapUv*uWeave).rgb;wv.b=mix(.5,wv.b,wvK);diffuseColor.rgb*=.45+1.1*wv.b;' : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
	${wv ? 'normal=normalize(normal+(tbn[0]*(wv.r*2.-1.)-tbn[1]*(wv.g*2.-1.))*.55*wvK);' : ''}`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\ngCloth=smoothstep(.62,.85,roughnessFactor)*(1.-metalnessFactor);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=uEmi*smoothstep(.18,.95,oM.b)*uGlow;'),
  });
  return m;
}
/** Weapons and rigid props */
export function propMaterial(t: OutfitTex, emissive: Color, fx: FxUniforms): MeshStandardMaterial { const m = outfitMaterial(t, new Color(1, 1, 1), new Color(1, 1, 1), emissive, fx); m.side = FrontSide; return m; }
