// Optical pipeline from the user-provided QuartzCore reference.
// Single-lens overlay: transparent outside; both shadow uniforms are disabled.
export const vertexShader = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

export const blurShader = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uSrc;
uniform vec2 uDir;
uniform float uSrcLod;
void main() {
  vec4 acc = textureLod(uSrc, vUv, uSrcLod) * 0.2270270270;
  acc += textureLod(uSrc, clamp(vUv + uDir * 1.3846153846, vec2(0.0005), vec2(0.9995)), uSrcLod) * 0.3162162162;
  acc += textureLod(uSrc, clamp(vUv - uDir * 1.3846153846, vec2(0.0005), vec2(0.9995)), uSrcLod) * 0.3162162162;
  acc += textureLod(uSrc, clamp(vUv + uDir * 3.2307692308, vec2(0.0005), vec2(0.9995)), uSrcLod) * 0.0702702703;
  acc += textureLod(uSrc, clamp(vUv - uDir * 3.2307692308, vec2(0.0005), vec2(0.9995)), uSrcLod) * 0.0702702703;
  fragColor = acc;
}
`;

export const glassShader = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uBackdrop;
uniform vec2 uResolution;
uniform float uDpr;
uniform float uOutlineWidth;
uniform float uOutlineStrength;
uniform int uLayout;

uniform vec4 uShapeA;
uniform vec4 uShapeB;
uniform vec4 uShapeC;
uniform float uCornerRadius;
uniform float uMergeK;

uniform vec4 uHudRect;
uniform float uHudRadius;
uniform vec4 uHintRect;
uniform float uHintRadius;
uniform float uHudDark;

uniform float uInnerRefractionAmount;
uniform float uInnerRefractionHeight;
uniform float uOuterRefractionAmount;
uniform float uOuterRefractionHeight;
uniform float uRefractionThreshold0;
uniform float uRefractionThreshold1;
uniform float uRefractionOpacity;

uniform float uBlurRadius;
uniform float uEdgeBleedAmount;
uniform float uEdgeBleedHeight;
uniform float uEdgeBleedBlur;
uniform float uEdgeBleedOpacity;
uniform vec2 uBleedDarken;

uniform float uAberrationAmount;
uniform float uAberrationHeight;
uniform float uAberrationOffset;
uniform vec2 uAberrationDir;

uniform float uFaceOpacity;
uniform float uFaceMaxLumaComp;
uniform vec4 uFaceCm0;
uniform vec4 uFaceCm1;
uniform vec4 uFaceCm2;
uniform vec4 uBleedCm0;
uniform vec4 uBleedCm1;
uniform vec4 uBleedCm2;

uniform float uBlurFillEnabled;
uniform float uBlurFillRadius;
uniform float uBlurFillLighten;
uniform float uBlurFillDarken;
uniform float uBlurFillNormal;

uniform vec2 uKeyFillDir;
uniform float uKeyFillHeight;
uniform float uKeyFillSpread;
uniform float uKeyFillAmount;
uniform float uKeyFillEffectOffset;
uniform float uKeyFillColorBias;
uniform float uWantsHighlightBiasCorrection;

uniform vec2 uShadowOffset;
uniform float uShadowRadius;
uniform float uShadowOpacity;
uniform float uRingShadowStrokeWidth;
uniform float uRingShadowRadius;
uniform float uRingShadowOpacity;
uniform vec2 uRingShadowOffset;

float sat(float x) { return clamp(x, 0.0, 1.0); }
vec2 sat(vec2 x) { return clamp(x, 0.0, 1.0); }
vec3 sat(vec3 x) { return clamp(x, 0.0, 1.0); }

float glassProfile(float negD, float invH, float amount) {
  float t = sat(negD * invH);
  float s = sat(sqrt(max(0.0, t * (2.0 - t))));
  return amount * (1.0 - s);
}

float appleGaussCdf(float z) {
  float x = sat(z * 0.25 + 0.5) * 4.0 - 2.0;
  float x2 = x * x;
  float p = 0.002954483;
  p = p * x2 - 0.034454346;
  p = p * x2 + 0.168212891;
  p = p * x2 - 0.560546875;
  return sat(p * x + 0.5);
}

float appleSupercircleCorner(vec2 q, vec2 halfSize, float radius) {
  float r = min(radius, min(halfSize.x, halfSize.y));
  float eff = r * 1.528665;
  vec2 delta = q - halfSize + vec2(eff);
  vec2 p = max(vec2(0.0), delta / max(eff, 1e-4));
  float lenP = length(p);
  float mx = max(p.x, p.y);
  float mn = min(p.x, p.y);
  float ratio = mx > 0.0 ? sat(mn / mx) : 0.0;
  float poly = 3.156009912 - ratio * 0.926054001;
  poly = poly * ratio - 3.641220093;
  poly = poly * ratio + 1.268030047;
  poly = poly * ratio + 0.268530995;
  float denom = 1.0 - ratio * ratio * sat(lenP) * poly;
  float dSuper = lenP + 1.0 - 1.0 / max(denom, 1e-4);
  vec2 circ = max(vec2(0.0), p * 1.528665 - vec2(0.528665));
  float dCirc = length(circ) * 0.654165566 + 0.345834434;
  float k = sat((1.528665 - min(halfSize.x, halfSize.y) / max(r, 1e-4)) * 1.891557217);
  float blend = mix(dSuper, dCirc, k);
  float inside = min(max(q.x - halfSize.x + mix(eff, r, k), q.y - halfSize.y + mix(eff, r, k)), 0.0);
  return inside + eff * (blend - 1.0);
}

float smin(float a, float b, float k) {
  if (k <= 0.001) return min(a, b);
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * h * k * (1.0 / 6.0);
}

float evalSceneSdf(vec2 p) {
  float dA = appleSupercircleCorner(abs(p - uShapeA.xy), uShapeA.zw, uCornerRadius);
  if (uLayout == 1) {
    return dA;
  }
  float dB = appleSupercircleCorner(abs(p - uShapeB.xy), uShapeB.zw, min(uCornerRadius, min(uShapeB.z, uShapeB.w)));
  float d = smin(dA, dB, uMergeK);
  if (uLayout == 2) {
    float dC = appleSupercircleCorner(abs(p - uShapeC.xy), uShapeC.zw, min(uCornerRadius, min(uShapeC.z, uShapeC.w)));
    d = smin(d, dC, uMergeK);
  }
  return d;
}

vec2 evalSceneGrad(vec2 p) {
  float eps = 0.75;
  vec2 g = vec2(
    evalSceneSdf(p + vec2(eps, 0.0)) - evalSceneSdf(p - vec2(eps, 0.0)),
    evalSceneSdf(p + vec2(0.0, eps)) - evalSceneSdf(p - vec2(0.0, eps))
  );
  float l = length(g);
  return l > 1e-5 ? g / l : vec2(0.0, 1.0);
}

float evalPanelSdf(vec2 p, vec4 rect, float rad) {
  return appleSupercircleCorner(abs(p - rect.xy), rect.zw, rad);
}

vec2 evalPanelGrad(vec2 p, vec4 rect, float rad) {
  float eps = 0.75;
  vec2 g = vec2(
    evalPanelSdf(p + vec2(eps, 0.0), rect, rad) - evalPanelSdf(p - vec2(eps, 0.0), rect, rad),
    evalPanelSdf(p + vec2(0.0, eps), rect, rad) - evalPanelSdf(p - vec2(0.0, eps), rect, rad)
  );
  float l = length(g);
  return l > 1e-5 ? g / l : vec2(0.0, 1.0);
}

float radiusToLod(float r) {
  if (r <= 0.05) return 0.0;
  float adj = r < 2.0 ? r * 0.5 + 1.0 : r;
  return max(0.0, log2(max(adj, 1.0)));
}

vec4 sampleSmoothMip(vec2 uv, float blurRadius, vec2 quarterTexel) {
  float lod = radiusToLod(blurRadius);
  if (lod < 0.05) {
    return textureLod(uBackdrop, uv, 0.0);
  }
  vec2 o = lod * quarterTexel * min(lod, 1.0);
  vec4 s = textureLod(uBackdrop, uv + o, lod);
  s += textureLod(uBackdrop, uv + vec2(o.x, -o.y), lod);
  s += textureLod(uBackdrop, uv + vec2(-o.x, o.y), lod);
  s += textureLod(uBackdrop, uv - o, lod);
  return s * 0.25;
}

vec3 applyColorMatrix(vec3 c, vec4 m0, vec4 m1, vec4 m2) {
  return vec3(
    dot(c, m0.rgb) + m0.a,
    dot(c, m1.rgb) + m1.a,
    dot(c, m2.rgb) + m2.a
  );
}

vec3 applyFaceLumaComp(vec3 c, float comp) {
  if (comp <= 0.0) return c;
  float luma = dot(vec3(0.2126, 0.7152, 0.0722), c);
  float scale = sat(1.0 - luma * comp);
  vec3 scaled = c * scale;
  float satBoost = 1.0 + (1.0 - scale) * 0.3;
  return mix(vec3(scale * luma), scaled, satBoost);
}

vec4 aberrateBackdrop(vec2 uv, vec2 offsetUv, float blurRadius, vec2 quarterTexel) {
  vec4 acc = vec4(0.0);
  for (int i = 0; i < 3; i++) {
    float w = 1.0 - float(i) / 3.0;
    vec4 s = sampleSmoothMip(clamp(uv + offsetUv * w, vec2(0.0005), vec2(0.9995)), blurRadius, quarterTexel);
    acc.r += s.r * w;
    acc.g += s.g * (1.0 - w);
    acc.a += s.a;
  }
  for (int i = 0; i < 4; i++) {
    float w = float(i) / 3.0;
    vec4 s = sampleSmoothMip(clamp(uv - offsetUv * w, vec2(0.0005), vec2(0.9995)), blurRadius, quarterTexel);
    acc.g += s.g * (1.0 - w);
    acc.b += s.b * w;
    acc.a += s.a;
  }
  return vec4(acc.r * 0.5, acc.g * (1.0 / 3.0), acc.b * 0.5, acc.a * (1.0 / 7.0));
}

float computeKeyFillHighlight(float d, float fw, vec2 grad, float height, float spread, float amount, float effectOffset) {
  if (height <= 0.0) return 0.0;
  float dEff = d + effectOffset;
  float negD = -dEff;
  if (dEff >= 0.5 * fw || negD >= height + 0.5 * fw) return 0.0;
  float t = sat(negD / height);
  float falloff = mix(t < 1.0 ? 1.0 : 0.0, 1.0 - t, 0.75);
  float innerEdge = sat((dEff + height) / fw + 0.5);
  float outerEdge = sat(negD / fw + 0.5);
  float mask = falloff * innerEdge * outerEdge;
  float dirDot = dot(uKeyFillDir, grad);
  float invSpread = 1.0 / max(1.0 - spread, 1e-6);
  vec2 twoSide = sat((vec2(dirDot, -dirDot) - vec2(spread)) * invSpread) * mask;
  vec2 compressed = twoSide / max(vec2(1.0) + amount * (vec2(1.0) - twoSide), vec2(1e-6));
  return compressed.x + compressed.y;
}


void main() {
  vec2 px = vUv * uResolution;
  vec2 pxToUv = 1.0 / uResolution;
  vec2 quarterTexel = 0.25 * pxToUv;

  float d = evalSceneSdf(px);
  vec2 grad = evalSceneGrad(px);
  float fw = max(fwidth(d), 1e-4);
  float coverage = sat(0.5 - d / fw);
  vec2 dispVec = grad * pxToUv;

  float highlight = computeKeyFillHighlight(
    d, fw, grad, uKeyFillHeight, uKeyFillSpread, uKeyFillAmount, uKeyFillEffectOffset
  );

  float ringShadow = 0.0;
  if (uRingShadowOpacity > 0.0 && coverage > 0.0) {
    float dRing = evalSceneSdf(px + uRingShadowOffset);
    float invR = 1.0 / max(uRingShadowRadius, 1e-6);
    float z0 = dRing * invR * 0.7071;
    float z1 = (dRing + uRingShadowStrokeWidth) * invR * 0.7071;
    float band = sat(appleGaussCdf(z0) - appleGaussCdf(z1));
    ringShadow = uRingShadowOpacity * band * coverage;
  }

  vec3 backdropSharp = textureLod(uBackdrop, vUv, 0.0).rgb;
  vec3 outsideColor = backdropSharp;
  if (coverage < 1.0 && uShadowOpacity > 0.0) {
    float dSh = evalSceneSdf(px + uShadowOffset);
    float shadowAlpha = uShadowOpacity * appleGaussCdf(dSh / max(uShadowRadius, 1e-4));
    outsideColor = mix(backdropSharp, backdropSharp * vec3(0.08, 0.09, 0.12), shadowAlpha * (1.0 - coverage));
  }

  vec3 glassColor = backdropSharp;
  if (coverage > 0.0) {
    float negD = -d;
    float invInnerH = 1.0 / max(uInnerRefractionHeight, 1e-4);
    float innerDisp = glassProfile(negD, invInnerH, uInnerRefractionAmount);
    float dRefract = d + innerDisp;

    float blurScale = mix(1.0, 0.25, sat((dRefract + uInnerRefractionHeight) / max(uInnerRefractionHeight, 1.0)));
    float localBlur = uBlurRadius * blurScale;
    vec2 refrUv = clamp(vUv + innerDisp * dispVec, vec2(0.0005), vec2(0.9995));

    vec3 refracted;
    if (uAberrationAmount > 0.001) {
      vec2 rotGrad = vec2(
        uAberrationDir.x * grad.x - uAberrationDir.y * grad.y,
        uAberrationDir.y * grad.x + uAberrationDir.x * grad.y
      );
      float invAberrH = 1.0 / max(uAberrationHeight, 1e-4);
      float aberrMag = glassProfile(negD - uAberrationOffset, invAberrH, uAberrationAmount);
      if (aberrMag > 0.05) {
        vec2 aberrUv = aberrMag * rotGrad * pxToUv;
        refracted = aberrateBackdrop(refrUv, aberrUv, localBlur, quarterTexel).rgb;
      } else {
        refracted = sampleSmoothMip(refrUv, localBlur, quarterTexel).rgb;
      }
    } else {
      refracted = sampleSmoothMip(refrUv, localBlur, quarterTexel).rgb;
    }

    if (uBlurFillEnabled > 0.5 && uBlurFillRadius > 0.2) {
      float fillLod = radiusToLod(uBlurFillRadius);
      vec3 blurred = textureLod(uBackdrop, refrUv, fillLod).rgb;
      vec3 darkened = min(refracted, blurred);
      vec3 lightened = max(refracted, blurred);
      vec3 blended = darkened * uBlurFillDarken + lightened * uBlurFillLighten + refracted * (1.0 - uBlurFillDarken - uBlurFillLighten);
      refracted = mix(blended, blurred, uBlurFillNormal);
    }

    if (uRefractionOpacity > 0.0) {
      float rimBand = sat((d - uRefractionThreshold0) / max(uRefractionThreshold1 - uRefractionThreshold0, 1e-4));
      if (rimBand > 0.001) {
        float invOuterH = 1.0 / max(uOuterRefractionHeight, 1e-4);
        float outerDisp = glassProfile(negD, invOuterH, uOuterRefractionAmount);
        vec2 outerUv = clamp(vUv - outerDisp * dispVec, vec2(0.0005), vec2(0.9995));
        float outerLod = radiusToLod(max(localBlur * 1.4, 3.5 * uDpr));
        vec3 outerCol = textureLod(uBackdrop, outerUv, outerLod).rgb;
        refracted = mix(refracted, outerCol, rimBand * rimBand * uRefractionOpacity);
      }
    }

    if (uFaceOpacity > 0.0) {
      vec3 cAdj = applyFaceLumaComp(refracted, uFaceMaxLumaComp);
      vec3 cMat = applyColorMatrix(cAdj, uFaceCm0, uFaceCm1, uFaceCm2);
      refracted = mix(refracted, cMat, uFaceOpacity);
    }

    if (uEdgeBleedOpacity > 0.0) {
      float edgeBand = sat((d + uEdgeBleedHeight) / max(uEdgeBleedHeight, 1e-4));
      if (edgeBand > 0.001) {
        float invBleedH = 1.0 / max(uEdgeBleedHeight, 1e-4);
        float bleedDisp = glassProfile(negD, invBleedH, uEdgeBleedAmount);
        vec2 bleedUv = clamp(vUv + bleedDisp * dispVec, vec2(0.0005), vec2(0.9995));
        vec3 bleedSample = textureLod(uBackdrop, bleedUv, radiusToLod(uEdgeBleedBlur)).rgb;
        vec3 bleedColor = applyColorMatrix(bleedSample, uBleedCm0, uBleedCm1, uBleedCm2);
        float luma = sat(dot(refracted, vec3(0.2125, 0.7154, 0.0721)));
        float dTerm = luma * uBleedDarken.x + uBleedDarken.y;
        float w = dTerm * dTerm * edgeBand;
        w = w * w * uEdgeBleedOpacity;
        refracted = mix(refracted, bleedColor, w);
      }
    }

    glassColor = refracted;
  }

  vec3 col = mix(outsideColor, glassColor, coverage);
  col *= (1.0 - ringShadow);

  if (highlight > 1e-6) {
    if (uFaceOpacity > 0.0) {
      vec3 rimSrc = applyFaceLumaComp(col, uFaceMaxLumaComp);
      vec3 rimMat = applyColorMatrix(rimSrc, uFaceCm0, uFaceCm1, uFaceCm2);
      if (uWantsHighlightBiasCorrection > 0.5) {
        rimMat = uKeyFillColorBias < 0.0 ? min(rimMat, col) : max(rimMat, col);
      }
      col = mix(col, rimMat, sat(uFaceOpacity * highlight));
    }
    vec3 sCurve = vec3(3.0) - 2.0 * sat(col);
    col = col * (vec3(1.0) + uKeyFillColorBias * highlight * sCurve);
    col += vec3(0.18 * max(uKeyFillColorBias, 0.0) * highlight);
  }


  // A fine, locally adaptive edge, attached to the same deforming SDF.
  // This adds visibility on flat backgrounds without a drop shadow or tint
  // over the center of the lens.
  float outline = smoothstep(-uOutlineWidth - fw * 0.5, -uOutlineWidth + fw * 0.5, d);
  float backdropLuma = dot(backdropSharp, vec3(0.2126, 0.7152, 0.0722));
  vec3 outlineColor = vec3(1.0 - smoothstep(0.30, 0.70, backdropLuma));
  col = mix(col, outlineColor, outline * uOutlineStrength);
  fragColor = vec4(sat(col), coverage);
}
`;
