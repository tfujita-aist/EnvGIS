import { GraticuleImageryProvider } from './graticule.js';
import { overlayGraticuleLabels } from './labels.js';

// Cesium.Viewer の生成
// 緯度経度グリッド （線 ＋ ラベル） の制御
// XY タイル座標グリッドの制御、
// sites.geojson のロード
// クリック通知などをまとめたモジュール。
export function createCesiumViewer(mapRoot, options = {}) {
  const {
    onMouseMove,
    changeThreshold = {
      deg: 0.00001,
      height: 0.1
    }
  } = options;
  const viewer = new Cesium.Viewer(mapRoot, {
    terrain: Cesium.Terrain.fromWorldTerrain(),
    timeline: false,
    animation: false,
    geocoder: false,
    homeButton: true,
    sceneModePicker: true,
    baseLayerPicker: true,
    navigationHelpButton: false,
    fullscreenButton: true,
    infoBox: true,
    selectionIndicator: true
  });
  customizeCesium();
  const scene = viewer.scene;
  const camera = viewer.camera;
  const ellipsoid = scene.globe.ellipsoid;
  scene.globe.depthTestAgainstTerrain = false;
  scene.postProcessStages.fxaa.enabled = true;
  if ('msaaSamples' in scene) {
    scene.msaaSamples = 4;  // WebGL2 のみ有効
  }
  scene.requestRender();  // 初回の強制レンダ

  // ----------------------------
  // ----- Cesium カスタマイズ -----
  // ----------------------------
  function customizeCesium() {
    customizeSelectBaseMap();
  }
  function customizeSelectBaseMap() {
    addGsiBaseMap();
    addOtherBaseMap();
  }
  function createProviderViewModel(opts) {
    return new Cesium.ProviderViewModel({
      name: opts.name,
      ...(opts.tooltip != null ? { tooltip: opts.tooltip } : {}),
      ...(opts.iconUrl != null ? { iconUrl: opts.iconUrl } : {}),
      ...(opts.category != null ? { category: opts.category } : {}),
      creationFunction: () =>
        new Cesium.UrlTemplateImageryProvider({
          url: opts.url,
          ...(opts.subdomains != null ? { subdomains: opts.subdomains } : {}),
          ...(opts.maximumLevel != null ? { maximumLevel: opts.maximumLevel } : {}),
          tilingScheme: new Cesium.WebMercatorTilingScheme(),
          ...(opts.credit != null ? { credit: opts.credit } : {})
        }),
    });
  }
  function addGsiBaseMap() {
    const credit = new Cesium.Credit('<a target="_blank" rel="noopener" href="https://maps.gsi.go.jp/development/ichiran.html">国土地理院</a>');
    const gsiVMs = [
      createProviderViewModel({
        name: '標準地図',
        tooltip: '国土地理院 標準地図',
        iconUrl: './res/img/icon/gsiStd.png',
        category: '地理院タイル',
        url: 'https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png',
        maximumLevel: 18,
        credit: credit
      }),
      createProviderViewModel({
        name: '淡色地図',
        tooltip: '国土地理院 淡色地図',
        iconUrl: './res/img/icon/gsiPale.png',
        category: '地理院タイル',
        url: 'https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png',
        maximumLevel: 18,
        credit: credit
      }),
      createProviderViewModel({
        name: '白地図',
        tooltip: '国土地理院 白地図',
        iconUrl: './res/img/icon/gsiBlank.png',
        category: '地理院タイル',
        url: 'https://cyberjapandata.gsi.go.jp/xyz/blank/{z}/{x}/{y}.png',
        maximumLevel: 14,
        credit: credit
      }),
      createProviderViewModel({
        name: 'シームレス',
        tooltip: '国土地理院 シームレス',
        iconUrl: './res/img/icon/gsiSeamless.jpg',
        category: '地理院タイル',
        url: 'https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg',
        maximumLevel: 18,
        credit: credit
      })
    ];
    const pickerVM = viewer.baseLayerPicker.viewModel;  // 既定の候補に GSI を追加
    pickerVM.imageryProviderViewModels.unshift(...gsiVMs);  // 先頭に並べたいので unshift
    // 起動時に GSI 標準地図を選択したい場合は以下を有効化
    // pickerVM.selectedImagery = gsiVMs[0];
  }
  function addOtherBaseMap() {
    addEsriBaseMap();
    addOtmBaseMap();
    addMieruneBaseMap();
  }
  function addEsriBaseMap() {
    const blp = viewer.baseLayerPicker.viewModel;
    const list = blp.imageryProviderViewModels;
    const esriVMs = [
      createProviderViewModel({
        name: 'Esri World Street Map',
        tooltip: 'This worldwide street map presents highway-level data for the world. Street-level data includes the United States; much of Canada; Mexico; Europe; Japan; Australia and New Zealand; India; South America and Central America; Africa; and most of the Middle East. This comprehensive street map includes highways, major roads, minor roads, one-way arrow indicators, railways, water features, administrative boundaries, cities, parks, and landmarks, overlaid on shaded relief imagery for added context. The map also includes building footprints for selected areas. Coverage is provided down to ~1:4k with ~1:1k and ~1:2k data available in select urban areas. The street map was developed by Esri using Esri basemap data, Garmin basemap layers, U.S. Geological Survey (USGS) elevation data, Intact Forest Landscape (IFL) data for the world; HERE data for Europe, Australia and New Zealand, North America, South America and Central America, Africa, India, and most of the Middle East; OpenStreetMap contributors for select countries in Africa and Pacific Islands; NGCC data for China; and select data from the GIS user community. For more information on this map, including the terms of use, visit us online at https://goto.arcgisonline.com/maps/World_Street_Map',
        iconUrl: './res/img/icon/esriWorldStreetMap.jpeg',
        category: 'Other',
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
        maximumLevel: 19,
        credit: new Cesium.Credit('Sources: Esri, HERE, Garmin, USGS, Intermap, INCREMENT P, NRCan, Esri Japan, METI, Esri China (Hong Kong), Esri Korea, Esri (Thailand), NGCC, (c) OpenStreetMap contributors, and the GIS User Community')
      }),
      createProviderViewModel({
        name: 'Esri World Topographic Map',
        tooltip: 'This map is designed to be used as a basemap by GIS professionals and as a reference map by anyone. The map includes administrative boundaries, cities, water features, physiographic features, parks, landmarks, highways, roads, railways, and airports overlaid on land cover and shaded relief imagery for added context. The map provides coverage for the world down to a scale of ~1:72k. Coverage is provided down to ~1:4k for the following areas: Australia and New Zealand; India; Europe; Canada; Mexico; the continental United States and Hawaii; South America and Central America; Africa; and most of the Middle East. Coverage down to ~1:1k and ~1:2k is available in select urban areas. This basemap was compiled from a variety of best available sources from several data providers, including the U.S. Geological Survey (USGS), U.S. Environmental Protection Agency (EPA), U.S. National Park Service (NPS), Food and Agriculture Organization of the United Nations (FAO), Department of Natural Resources Canada (NRCAN), GeoBase, Agriculture and Agri-Food Canada, Garmin, HERE, Esri, OpenStreetMap contributors, and the GIS User Community. For more information on this map, including our terms of use, visit us online at https://goto.arcgisonline.com/maps/World_Topo_Map',
        iconUrl: './res/img/icon/esriWorldTopographicMap.jpeg',
        category: 'Other',
        url: 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
        maximumLevel: 19,
        credit: new Cesium.Credit('Sources: Esri, HERE, Garmin, Intermap, increment P Corp., GEBCO, USGS, FAO, NPS, NRCAN, GeoBase, IGN, Kadaster NL, Ordnance Survey, Esri Japan, METI, Esri China (Hong Kong), (c) OpenStreetMap contributors, and the GIS User Community')
      })
    ];
    // Esri World Ocean の直後に挿入
    const idx = list.findIndex(vm => vm.name === 'Esri World Ocean');
    const insertAt = idx >= 0 ? idx + 1 : list.length;
    blp.imageryProviderViewModels = [
      ...list.slice(0, insertAt),
      ...esriVMs,
      ...list.slice(insertAt)
    ];
  }
  function addOtmBaseMap() {
    const credit = new Cesium.Credit('map data: &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors, <a href="http://viewfinderpanoramas.org/">SRTM</a> | map style: &copy; <a href="https://opentopomap.org/" target="_blank">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank">CC-BY-SA</a>)');
    const otmVM = createProviderViewModel({
      name: 'OpenTopoMap',
      tooltip: 'OpenTopoMap ist eine freie, topografische Karte, die aus den Daten der OpenStreetMap und SRTM-Höhendaten generiert wird. Der Kartenstil orientiert sich an den amtlichen Karten und setzt auf gute Lesbarkeit durch hohen Kontrast und ausgewogene Signaturen.',
      iconUrl: './res/img/icon/openTopoMap.png',
      category: 'Other',
      url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
      subdomains: ['a','b','c'],
      maximumLevel: 17,
      credit: credit
    });
    const pickerVM = viewer.baseLayerPicker.viewModel;
    pickerVM.imageryProviderViewModels.push(otmVM);
  }
  function addMieruneBaseMap() {
    const credit = new Cesium.Credit('<a href="https://mierune.co.jp">MIERUNE Inc.</a> &copy; <a href="https://www.openmaptiles.org/" target="_blank">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors');
    const mieruneVMs = [
      createProviderViewModel({
        name: 'MIERUNE',
        iconUrl: './res/img/icon/mierune.png',
        category: 'Other',
        url: 'https://tile.mierune.co.jp/mierune/{z}/{x}/{y}.png',
        maximumLevel: 18,
        credit: credit
      }),
      createProviderViewModel({
        name: 'MIERUNE MONO',
        iconUrl: './res/img/icon/mieruneMono.png',
        category: 'Other',
        url: 'https://tile.mierune.co.jp/mierune_mono/{z}/{x}/{y}.png',
        maximumLevel: 18,
        credit: credit
      })
    ];
    const pickerVM = viewer.baseLayerPicker.viewModel;
    pickerVM.imageryProviderViewModels.push(...mieruneVMs);
  }
  // ---------------------------------
  // ----- マウスポインタ座標リードアウト -----
  // ---------------------------------
  function pickCartographic(winPos) {
    const ray = camera.getPickRay(winPos);  // 地形を考慮して pick
    if (ray) {
      const cartesianOnTerrain = scene.globe.pick(ray, scene);
      if (cartesianOnTerrain) {
        return Cesium.Cartographic.fromCartesian(cartesianOnTerrain);
      }
    }
    // 地形が取れないときは楕円体へフォールバック
    const ell = camera.pickEllipsoid(winPos, ellipsoid);
    if (ell) {
      const c = Cesium.Cartographic.fromCartesian(ell);
      // 地形がロード済みなら実標高を補完 （未ロード時は undefined）
      const h = scene.globe.getHeight(new Cesium.Cartographic(c.longitude, c.latitude));
      if (Number.isFinite(h)) {
        c.height = h;
      }
      return c;
    }
    return null;
  }

  function hasSignificantChange(prev, next) {
    if (!prev || !prev.valid) {
      return true;
    }
    if (!next || !next.valid) {
      return true;
    }
    const dLat = Math.abs(prev.latitude - next.latitude);
    const dLon = Math.abs(prev.longitude - next.longitude);
    const dHt = (Number.isFinite(prev.height) && Number.isFinite(next.height))
              ? Math.abs(prev.height - next.height)
              : (prev.height !== next.height ? Infinity : 0);
    return dLat >= changeThreshold.deg || dLon >= changeThreshold.deg || dHt >= changeThreshold.height;
  }

  function notifyMousePosition(pos) {
    try {
      if (typeof onMouseMove === 'function') {
        onMouseMove({ ...pos });
      }
    } catch (e) {
      console.warn('onMouseMove handler threw', e); // 呼び出し先の例外で破綻させない
    }
  }

  const canvas = scene.canvas;
  let rafId = 0;
  let lastClient = null;
  let lastNotified = { valid: false };

  function updateReadout() {
    rafId = 0;
    if (!lastClient) {
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const winPos = new Cesium.Cartesian2(lastClient.x - rect.left, lastClient.y - rect.top);
    const carto = pickCartographic(winPos);
    const next = {
      latitude: undefined,
      longitude: undefined,
      height: undefined,
      valid: false
    };
    if (carto) {
      next.latitude = Cesium.Math.toDegrees(carto.latitude);
      next.longitude = Cesium.Math.toDegrees(carto.longitude);
      next.height = Number.isFinite(carto.height) ? carto.height : undefined;
      next.valid = true;
    }
    if (hasSignificantChange(lastNotified, next)) {
      lastNotified = { ...next };
      notifyMousePosition(next);
    }
  }

  function scheduleUpdate(e) {
    lastClient = {
      x: e.clientX,
      y: e.clientY
    };
    if (!rafId) {
      rafId = requestAnimationFrame(updateReadout);
    }
  }

  canvas.addEventListener('pointermove', scheduleUpdate);

  // ------------------------
  // ----- 緯度経度グリッド -----
  // ------------------------
  let latlonLayer = null;
  let latlonProvider = null;
  let currentStep = null;
  let stepChangedSinceLastReload = false;

  const labels = overlayGraticuleLabels(viewer, {
    onStepChange(step) {
      currentStep = step;
      if (!latlonLayer) {
        // 初回 ON 直後などで作られていなければ作る
        buildLatLonLayer(currentStep);
        scene.requestRender();
        return;
      }
      // 既にあるなら刻みだけ更新
      latlonProvider?.setFixedStep?.(step);
      stepChangedSinceLastReload = true;  // 後で作り直す様にフラグを立てる
      scene.requestRender();
    }
  });

  const onCamChanged = () => {
    if (labels.getCurrentStep()) {
      scene.requestRender();
    }
  };
  camera.changed.addEventListener(onCamChanged);

  const onCamMoveEnd = () => {
    // カメラ位置ログ出力
    // 画面中央を pick して見ている地点の緯度経度を取得
    const rect = scene.canvas.getBoundingClientRect();
    const centerWin = new Cesium.Cartesian2(rect.width / 2, rect.height / 2);
    let centerCarto = null;
    const ray = viewer.camera.getPickRay(centerWin);
    if (ray) {
      const onTerrain = scene.globe.pick(ray, scene);
      if (onTerrain) {
        centerCarto = Cesium.Cartographic.fromCartesian(onTerrain);
      }
    }
    if (!centerCarto) {
      const onEllipsoid = viewer.camera.pickEllipsoid(centerWin, scene.globe.ellipsoid);
      if (onEllipsoid) {
        centerCarto = Cesium.Cartographic.fromCartesian(onEllipsoid);
      }
    }
    // カメラ自身の高さと向き
    const cam = viewer.camera.positionCartographic;
    const camHeight = cam.height;
    const heading = Cesium.Math.toDegrees(viewer.camera.heading);
    const pitch = Cesium.Math.toDegrees(viewer.camera.pitch);
    const roll = Cesium.Math.toDegrees(viewer.camera.roll);
    if (centerCarto) {
      const lat = Cesium.Math.toDegrees(centerCarto.latitude);
      const lon = Cesium.Math.toDegrees(centerCarto.longitude);
      console.log(
        `center lat=${lat.toFixed(6)}, lon=${lon.toFixed(6)}, camHeight=${Math.round(camHeight)}m`,
        `(heading=${heading.toFixed(1)}, pitch=${pitch.toFixed(1)}, roll=${roll.toFixed(1)})`
      );
    }
    if (!latlonLayer) {
      return;
    }
    if (stepChangedSinceLastReload) {
      buildLatLonLayer(currentStep);  // 作り直し （Cesium の内部キャッシュも破棄）
      stepChangedSinceLastReload = false;
    } else {
      latlonProvider?.invalidate?.(); // 刻み不変なら再描画だけ
    }
    labels.drawNow(); // 刻みを再計算して通知
    scene.requestRender();
  };
  camera.moveEnd.addEventListener(onCamMoveEnd);

  const onMorph = () => {
    if (!labels.getCurrentStep()) {
      return;
    }
    buildLatLonLayer(currentStep);
    labels.drawNow(); // モード切替直後に刻みを再計算して通知
    scene.requestRender();
  };
  scene.morphComplete.addEventListener(onMorph);

  function buildLatLonLayer(step) {
    // 既存レイヤがあれば削除 （キャッシュ破棄）
    if (latlonLayer) {
      try {
        viewer.imageryLayers.remove(latlonLayer, true);
      } catch {
      }
      latlonLayer = null;
      latlonProvider = null;
    }
    const scheme = viewer.scene.mode === Cesium.SceneMode.SCENE2D ? new Cesium.GeographicTilingScheme() : new Cesium.WebMercatorTilingScheme();
    latlonProvider = new GraticuleImageryProvider({
      tilingScheme: scheme,
      rectangle: scheme.rectangle,
      maximumLevel: 28,
      lineColor: 'rgba(255,255,255,0.85)',
      lineWidth: 1,
      hiDpi: true,
      targetPx: 72,
      fixedStep: step,  // ラベルと同じ刻みを設定
      debugFill: false
    });
    latlonLayer = viewer.imageryLayers.addImageryProvider(latlonProvider);
    // 常に最前面に固定
    if ('zIndex' in latlonLayer) {
      latlonLayer.zIndex = 10000; // 新しい Cesium 対応
    } else {
      viewer.imageryLayers.raiseToTop(latlonLayer); // 古い Cesium 対応
    }
    latlonLayer.alpha = 0.85;
    latlonLayer.show = true;
    viewer.scene.requestRender();
  }

  function setLatLonGrid(on) {
    if (on && !latlonLayer) {
      // 現在のビューから刻みを計算し、線レイヤを作る
      const step = labels.computeStepForView();
      currentStep = step ? { dLon: step.dLon, dLat: step.dLat } : null;
      buildLatLonLayer(currentStep);  // step が null の場合でも、プロバイダは自身で刻みを決められるので必ず作る
      labels.start();
      labels.drawNow();
      scene.requestRender();
    } else if (!on) {
      // OFF 時は、レイヤ有無に関係なく必ずラベルを止める
      try {
        labels.stop();
      } catch {
      }
      // 線レイヤがあれば消す
      if (latlonLayer) {
        try {
          viewer.imageryLayers.remove(latlonLayer, false);
        } catch {
        }
        latlonLayer = null;
        latlonProvider = null;
      }
    }
  }

  // ----------------------------
  // ----- XY タイル座標グリッド -----
  // ----------------------------
  let tileLayer = null;

  function setXYGrid(on) {
    if (on && !tileLayer) {
      tileLayer = viewer.imageryLayers.addImageryProvider(new Cesium.TileCoordinatesImageryProvider());
      tileLayer.alpha = 0.85;
    } else if (!on && tileLayer) {
      try {
        viewer.imageryLayers.remove(tileLayer, false);
      } catch {
      }
      tileLayer = null;
    }
  }

  function onResize() {
    try {
      if (viewer && typeof viewer.resize === 'function') {
        viewer.resize();
      } else if (viewer && viewer.scene && typeof viewer.scene.requestRender === 'function') {
        viewer.scene.requestRender();
      }
    } catch {
    }
  }

  return {
    viewer,
    setLatLonGrid,
    setXYGrid,
    resize() {
      onResize();
    },
    destroy() {
      try {
        if (rafId) {
          cancelAnimationFrame(rafId);
        }
      } catch {
      }
      try {
        canvas.removeEventListener('pointermove', scheduleUpdate);
      } catch {
      }
      try {
        labels.stop();
      } catch {
      }
      try {
        scene.morphComplete.removeEventListener(onMorph);
      } catch {
      }
      try {
        camera.moveEnd.removeEventListener(onCamMoveEnd);
      } catch {
      }
      try {
        camera.changed.removeEventListener(onCamChanged);
      } catch {
      }
      try {
        latlonLayer && viewer.imageryLayers.remove(latlonLayer, false);
      } catch {
      }
      try {
        tileLayer && viewer.imageryLayers.remove(tileLayer, false);
      } catch {
      }
      try {
        if (viewer && !viewer.isDestroyed()) {
          viewer.destroy();
        }
      } catch {
      }
    }
  };
}