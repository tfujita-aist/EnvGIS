export const LAYERS = [
  {
    id: 'sites',
    type: 'geojson-point',
    isHome: true,
    options: {
      url: 'dat/point/sites.geojson',
      labelProp: 'name',
      pixelSize: 10,
      color: '#1976d2'
    }
  },
  // {
  //   id: 'gw_streamlines',
  //   type: 'geojson-line',
  //   options: {
  //     url: 'dat/line/gw_streamlines.geojson',
  //     color: '#38bdf8',
  //     width: 2,
  //     clampToGround: true,
  //     visible: false
  //   }
  // },
  {
    id: 'admin-tochigi-2019',
    type: 'geojson-polygon',
    options: {
      url: 'dat/polygon/N03-19_09_190101.geojson',
      fill: '#1565c0',
      fillOpacity: 0.15,
      outline: true,
      outlineColor: '#0d47a1',
      outlineWidth: 1.2,
      clampToGround: true,
      outlineOnTerrain: true,
      labelProp: 'N03_004', // 町名などのラベルも出したい場合
      visible: false
    }
  },
  {
    id: 'gsi_std',
    type: 'imagery-urltemplate',
    options: {
      urlTemplate: 'https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png',
      credit: '地理院地図 標準地図',
      opacity: 1.0,
      visible: false
    }
  },
  {
    id: 'gsi_pale',
    type: 'imagery-urltemplate',
    options: {
      urlTemplate: 'https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png',
      credit: '地理院地図 淡色地図',
      opacity: 1.0,
      visible: false
    }
  },
  {
    id: 'gsi_blank',
    type: 'imagery-urltemplate',
    options: {
      urlTemplate: 'https://cyberjapandata.gsi.go.jp/xyz/blank/{z}/{x}/{y}.png',
      credit: '地理院地図 白地図',
      opacity: 1.0,
      visible: false
    }
  },
  {
    id: 'gsi_seamless',
    type: 'imagery-urltemplate',
    options: {
      urlTemplate: 'https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg',
      credit: '地理院地図 写真',
      opacity: 1.0,
      visible: false
    }
  },
  {
    id: 'jma_nowc',
    type: 'imagery-jmanowc',
    options: {
      dateTime: '2025-09-01T00:00:00Z',  // データは UTC なので UTC ISO (末尾 Z 付き) とする
      mode: 'all',
      localPathTemplate: 'dat/raster/JMA/NOWC/{yyyy}/{mm}/{dd}/{hh}/{minsec}/{z}/{x}/{y}.png',
      localTimesPath: 'dat/times.json',
      liveUrlTemplate: 'https://www.jma.go.jp/bosai/jmatile/data/nowc/{YYYYMMDDhhmmss}/none/{YYYYMMDDhhmmss}/surf/hrpns/{z}/{x}/{y}.png',
      liveTimesUrl: 'https://www.jma.go.jp/bosai/jmatile/data/nowc/targetTimes_N1.json',
      supportedLevels: [4,6,8,10],
      snapPolicy: 'floor',
      minLevel: 4,
      maxLevel: 10,
      tileSize: 256,
      credit: 'JMA NowCast',
      fadeMs: 300,  // 画像切り替えのフェード時間 （ms）
      firstTileTimeoutMs: 800,  // 画像切り替え時の最初のタイルを待つ最大時間 (ms)  短くすると切替が機敏、長くするとチラつきにくい
      opacity: 0.8,
      visible: false
    }
  }
];