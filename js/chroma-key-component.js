/**
 * chroma-key-component.js
 * Custom A-Frame component for green-screen (chroma key) video overlays.
 *
 * Usage:
 *   <a-plane chroma-key-video="videoId: my-video; keyColor: #00FF00; similarity: 0.35; smoothness: 0.1; spill: 0.15"></a-plane>
 *
 * Attributes:
 *   videoId    — id of the <video> element in the DOM
 *   keyColor   — the color to key out (default: #00FF00 = green)
 *   similarity — how aggressively to cut (0.0–1.0, default 0.35)
 *   smoothness — edge feather width  (0.0–1.0, default 0.10)
 *   spill      — green spill suppression radius (0.0–1.0, default 0.15)
 */

AFRAME.registerComponent('chroma-key-video', {
  schema: {
    videoId:    { type: 'string', default: '' },
    keyColor:   { type: 'color',  default: '#00FF00' },
    similarity: { type: 'number', default: 0.35 },
    smoothness: { type: 'number', default: 0.10 },
    spill:      { type: 'number', default: 0.15 }
  },

  // ---------------------------------------------------------------------------
  // Vertex shader — just pass UVs through
  // ---------------------------------------------------------------------------
  _vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,

  // ---------------------------------------------------------------------------
  // Fragment shader — UV-space chroma key with spill removal
  //
  // Theory:
  //   Working in UV (Cb/Cr) colour space rather than raw RGB makes the key
  //   luminance-independent, so dark-green and bright-green areas are both
  //   removed cleanly without cutting into skin tones.
  // ---------------------------------------------------------------------------
  _fragmentShader: /* glsl */`
    uniform sampler2D map;
    uniform vec3      keyColor;    // The colour to remove
    uniform float     similarity;  // Core cut radius in UV space
    uniform float     smoothness;  // Soft-edge width beyond core
    uniform float     spill;       // Spill-suppression radius

    varying vec2 vUv;

    // Convert an RGB triplet to UV (Cb/Cr) colour-difference coordinates.
    // These are the chrominance axes used in standard chroma-key algorithms.
    vec2 RGBtoUV(vec3 rgb) {
      return vec2(
        rgb.r * -0.169 + rgb.g * -0.331 + rgb.b *  0.500 + 0.5,
        rgb.r *  0.500 + rgb.g * -0.419 + rgb.b * -0.081 + 0.5
      );
    }

    void main() {
      vec4 rgba = texture2D(map, vUv);

      // --- Chroma distance ---
      vec2 uvPixel = RGBtoUV(rgba.rgb);
      vec2 uvKey   = RGBtoUV(keyColor);
      float dist   = distance(uvPixel, uvKey);

      // dist < similarity            → fully transparent (in key)
      // similarity < dist < sim+smo  → smooth edge (feathered)
      // dist > similarity + smoothness → fully opaque (not in key)
      float baseMask = dist - similarity;
      float alpha    = pow(clamp(baseMask / max(smoothness, 0.0001), 0.0, 1.0), 1.5);
      rgba.a = alpha;

      // --- Spill suppression ---
      // Pixels just outside the key still carry a green cast ("spill").
      // We desaturate them proportionally to how close they are to the key.
      float spillMix = pow(clamp(baseMask / max(spill, 0.0001), 0.0, 1.0), 1.5);
      float luma = dot(rgba.rgb, vec3(0.2126, 0.7152, 0.0722)); // Rec. 709 luma
      rgba.rgb = mix(vec3(luma), rgba.rgb, spillMix);

      gl_FragColor = rgba;
    }
  `,

  // ---------------------------------------------------------------------------
  init
  // ---------------------------------------------------------------------------
  init: function () {
    this._videoEl       = null;
    this._videoTexture  = null;
    this._shaderMat     = null;
    this._meshReady     = false;

    this._buildMaterial();
    this._attachToMesh();

    // The mesh may not exist yet if the entity is still loading
    this.el.addEventListener('loaded', () => this._attachToMesh());

    // Mind-AR fires this when the target becomes visible;
    // use it to make sure the texture ticks resume
    this.el.sceneEl.addEventListener('targetFound', () => {
      this._meshReady = true;
    });
  },

  // ---------------------------------------------------------------------------
  update — called on init and whenever an attribute changes
  // ---------------------------------------------------------------------------
  update: function (oldData) {
    const d = this.data;

    // If the video source changed, rebuild the texture
    if (d.videoId !== oldData.videoId || !this._videoEl) {
      this._buildMaterial();
      this._attachToMesh();
      return;
    }

    if (!this._shaderMat) return;

    if (d.keyColor !== oldData.keyColor) {
      this._shaderMat.uniforms.keyColor.value.set(d.keyColor);
    }
    if (d.similarity !== oldData.similarity) {
      this._shaderMat.uniforms.similarity.value = d.similarity;
    }
    if (d.smoothness !== oldData.smoothness) {
      this._shaderMat.uniforms.smoothness.value = d.smoothness;
    }
    if (d.spill !== oldData.spill) {
      this._shaderMat.uniforms.spill.value = d.spill;
    }
  },

  // ---------------------------------------------------------------------------
  tick — keep the GPU texture in sync with the video stream every frame
  // ---------------------------------------------------------------------------
  tick: function () {
    if (
      this._videoTexture &&
      this._videoEl &&
      !this._videoEl.paused &&
      this._videoEl.readyState >= this._videoEl.HAVE_CURRENT_DATA
    ) {
      this._videoTexture.needsUpdate = true;
    }
  },

  // ---------------------------------------------------------------------------
  remove — clean up GPU resources
  // ---------------------------------------------------------------------------
  remove: function () {
    if (this._videoTexture) {
      this._videoTexture.dispose();
      this._videoTexture = null;
    }
    if (this._shaderMat) {
      this._shaderMat.dispose();
      this._shaderMat = null;
    }
  },

  // ---------------------------------------------------------------------------
  Private helpers
  // ---------------------------------------------------------------------------

  /**
   * Build (or rebuild) the ShaderMaterial from the current schema values.
   */
  _buildMaterial: function () {
    const d = this.data;

    // Tear down any previous resources
    if (this._videoTexture) this._videoTexture.dispose();
    if (this._shaderMat)    this._shaderMat.dispose();

    // Locate the video element
    this._videoEl = document.getElementById(d.videoId);
    if (!this._videoEl) {
      console.warn('[chroma-key-video] No <video> element found with id:', d.videoId);
      return;
    }

    // THREE.VideoTexture streams frames from the video element
    this._videoTexture = new THREE.VideoTexture(this._videoEl);
    this._videoTexture.minFilter = THREE.LinearFilter;
    this._videoTexture.magFilter = THREE.LinearFilter;
    // Use RGBA so the transparent shader output is respected
    this._videoTexture.format    = THREE.RGBAFormat;
    this._videoTexture.colorSpace = THREE.SRGBColorSpace;

    // ShaderMaterial — transparent so alpha channel is respected by WebGL
    this._shaderMat = new THREE.ShaderMaterial({
      uniforms: {
        map:        { value: this._videoTexture },
        keyColor:   { value: new THREE.Color(d.keyColor) },
        similarity: { value: d.similarity },
        smoothness: { value: d.smoothness },
        spill:      { value: d.spill }
      },
      vertexShader:   this._vertexShader,
      fragmentShader: this._fragmentShader,
      transparent:    true,
      depthWrite:     false,          // Prevents z-fighting with plane behind
      side:           THREE.DoubleSide
    });
  },

  /**
   * Apply the ShaderMaterial to the entity's Three.js mesh.
   * Called at init and after 'loaded' fires.
   */
  _attachToMesh: function () {
    if (!this._shaderMat) return;

    const mesh = this.el.getObject3D('mesh');
    if (!mesh) return; // not ready yet — will retry on 'loaded'

    // A-Frame planes are a Mesh; groups (e.g. GLTF) need traversal
    if (mesh.isMesh) {
      mesh.material = this._shaderMat;
    } else {
      mesh.traverse((node) => {
        if (node.isMesh) node.material = this._shaderMat;
      });
    }

    this._meshReady = true;
  }
});
