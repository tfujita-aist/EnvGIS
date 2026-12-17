let SAVED = null;

export function setUnderground(viewer, on, opts = {}) {
  if (!viewer || !viewer.scene || !viewer.scene.globe) {
    return;
  }
  const scene = viewer.scene;
  const globe = scene.globe;
  const {
    globeAlpha = 0.35,      // 地形の透過 （表面）
    backFaceAlpha = null,   // 地形の裏面 （指定しなければ既定を維持）
    brightnessShift = 0.25, // 雰囲気 （空） の明るさブースト
  } = opts;
  if (on) {
    // 既存設定を保存 （二重呼び出しでも最初だけ保存）
    if (!SAVED) {
      SAVED = {
        depthTest: globe.depthTestAgainstTerrain,
        transEnabled: globe.translucency ? globe.translucency.enabled : false,
        frontAlpha: globe.translucency ? globe.translucency.frontFaceAlpha : 1.0,
        backAlpha: globe.translucency ? globe.translucency.backFaceAlpha : 1.0,
        enableLighting: globe.enableLighting,
        skyBright: scene.skyAtmosphere ? scene.skyAtmosphere.brightnessShift : 0,
        shadows: viewer.shadows
      };
    }
    // 地形の前後を判定し、半透明に
    globe.depthTestAgainstTerrain = true;
    if (globe.translucency) {
      globe.translucency.enabled = true;
      globe.translucency.frontFaceAlpha = globeAlpha;
      if (backFaceAlpha != null) {
        globe.translucency.backFaceAlpha = backFaceAlpha;
      }
    }
    // 暗くならないようにライティング/シャドウを調整
    globe.enableLighting = false;
    viewer.shadows = false;
    if (scene.skyAtmosphere) {
      scene.skyAtmosphere.brightnessShift = brightnessShift;
    }
  } else {
    // 元に戻す
    if (SAVED) {
      globe.depthTestAgainstTerrain = SAVED.depthTest;
      if (globe.translucency) {
        globe.translucency.enabled = SAVED.transEnabled;
        globe.translucency.frontFaceAlpha = SAVED.frontAlpha;
        globe.translucency.backFaceAlpha = SAVED.backAlpha;
      }
      globe.enableLighting = SAVED.enableLighting;
      viewer.shadows = SAVED.shadows;
      if (scene.skyAtmosphere) {
        scene.skyAtmosphere.brightnessShift = SAVED.skyBright;
      }
      SAVED = null;
    }
  }
  try {
    scene.requestRender();
  } catch {
  }
}