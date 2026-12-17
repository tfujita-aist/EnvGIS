export const LAYERS = [
  {
    id: 'spring_water',
    type: 'geojson-point',
    options: {
      url: 'dat/point/spring_water.geojson',
      labelProp: 'name',
      font: '16px sans-serif',
      pixelSize: 12,
      color: '#7efff9ff',
      outlineColor: '#01579b',
      // ラベル表示の距離しきい値とフェード範囲
      labelMaxVisibleDistance: 200_000, // 200km まで表示
      // labelFadeNear: 60_000,            // 60km で不透明 1.0
      // labelFadeFar: 220_000             // 220km で透明 0.0
      visible: false,
      legend: {
        items: [
          {
            type: 'point',
            label: '湧水',
            color: '#7efff9ff',
            outline: '#01579b',
            size: 12
          }
        ]
      }
    }
  },
  // {
  //   id: 'sites',
  //   type: 'geojson-point',
  //   options: {
  //     url: 'dat/point/sites.geojson',
  //     labelProp: 'name',
  //     pixelSize: 10,
  //     color: '#1976d2',
  //     outlineColor: '#ffffff',
  //     visible: false,
  //     legend: {
  //       items: [
  //         {
  //           type: 'point',
  //           label: 'ポイント',
  //           color: '#1976d2',
  //           outline: '#ffffff',
  //           size: 10
  //         }
  //       ]
  //     }
  //   }
  // },
  // {
  //   id: 'streams',
  //   type: 'geojson-line-tiles',
  //   options: {
  //     urlTemplate: 'dat/polyline/streams/tiles/{z}/{x}/{y}.geojson',
  //     minZoom: 6,
  //     maxZoom: 13,
  //     tileBuffer: 0,
  //     clampToGround: true,
  //     color: '#63b3ff',
  //     width: 1.2,
  //     widthByHeight: { stops: [[  5_000, 2.0],[ 50_000, 1.2],[300_000, 0.7]] },
  //     // visibleHeightRange: [0, 500_000],
  //     // getColor: (props) => props?.RVLEVEL === 1 ? '#4ea9ff' : '#90cdf4',
  //     // getWidth: (props) => props?.RVLEVEL === 1 ? 2.0 : 1.0,
  //     visible: false
  //   }
  // },
  {
    id: 'nasu-sosui',
    type: 'geojson-line',
    options: {
      url: 'dat/polyline/nasu_sosui.geojson',
      color: '#ffff00',
      width: 3,
      clampToGround: true,
      widthScaleByHeight: { stops: [[  5_000, 3.0],[ 50_000, 2.0],[300_000, 1.0]] },
      minWidthPx: 3.0,
      visible: false,
      debug: true,
      legend: {
        items: [
          {
            type: 'line',
            label: '那珂疏水',
            color: '#ffff00',
            width: 3
          }
        ]
      }
    }
  },
  // {
  //   id: 'streams-tochigi',
  //   type: 'geojson-line',
  //   options: {
  //     url: 'dat/polyline/streams_Tochigi.geojson',
  //     color: '#38bdf8',
  //     width: 1,
  //     clampToGround: true,
  //     // getColor: (props) => props?.RVLEVEL === 1 ? '#4ea9ff' : '#90cdf4',
  //     // getWidth: (props) => props?.RVLEVEL === 1 ? 2.0 : 1.0,
  //     widthByHeight: { stops: [[  5_000, 2.0],[ 50_000, 1.0],[300_000, 0.5]] },
  //     // visibleHeightRange: [0, 500_000],
  //     minWidthPx: 1.0,
  //     visible: false,
  //     debug: true,
  //     legend: {
  //       items: [
  //         {
  //           type: 'line',
  //           label: '河川（栃木県）',
  //           color: '#38bdf8',
  //           width: 1
  //         }
  //       ]
  //     }
  //   }
  // },
  {
    id: 'streams-nakagawa',
    type: 'geojson-line',
    options: {
      url: 'dat/polyline/nakagawa_streams.geojson',
      color: '#1DEEFF',
      width: 0.5,
      clampToGround: true,
      getWidth: (p) => String(p?.W05_004 ?? '').trim() === '那珂川' ? 3.0 : 0.5,  // 那珂川を太く、それ以外は細く
      // widthByHeight: { stops: [[  5_000, 2.0],[ 50_000, 1.0],[300_000, 0.5]] },
      widthScaleByHeight: { stops: [[  5_000, 3.0],[ 50_000, 2.0],[300_000, 1.0]] }, // 倍率
      minWidthPx: 0.5,
      visible: false,
      debug: true,
      legend: {
        items: [
          {
            type: 'line',
            label: '河川（那珂川本流）',
            color: '#1DEEFF',
            width: 3
          },
          {
            type: 'line',
            label: '河川（那珂川支流）',
            color: '#1DEEFF',
            width: 1
          }
        ]
      }
    }
  },
  // {
  //   id: 'watershed-tochigi',
  //   type: 'geojson-polygon',
  //   options: {
  //     url: 'dat/polygon/watershed_basins_Tochigi_W07_003_clipped.geojson',
  //     outline: true,
  //     outlineColor: '#000000',
  //     outlineWidth: 0.8,
  //     clampToGround: false,
  //     fillOpacity: 0.35,
  //     getFill: (p) => {
  //       const key = p?.W07_003 || '';
  //       let h = 0;
  //       for (let i = 0; i < String(key).length; i++) {
  //         h = (h*31 + String(key).charCodeAt(i)) % 360;
  //       }
  //       return `hsl(${h},70%,70%)`;
  //     },
  //     // labelProp: 'W07_005',
  //     visible: false
  //   }
  // },
  {
    id: 'watershed-mesh-nakagawa',
    type: 'geojson-polygon',
    options: {
      url: 'dat/polygon/nakagawa_mesh.geojson',
      outline: true,
      outlineColor: '#000000',
      outlineWidth: 0.8,
      clampToGround: false,
      fillOpacity: 0.35,
      getFill: (p) => {
        const key = p?.W07_003 || '';
        let h = 0;
        for (let i = 0; i < String(key).length; i++) {
          h = (h*31 + String(key).charCodeAt(i)) % 360;
        }
        return `hsl(${h},70%,70%)`;
      },
      // labelProp: 'W07_005',
      visible: false
    }
  },
  {
    id: 'watershed-outline-nakagawa',
    type: 'geojson-line',
    isHome: true,
    options: {
      url: 'dat/polyline/nakagawa_outline.geojson',
      color: '#ff0000',
      width: 1,
      clampToGround: true,
      widthByHeight: { stops: [[  5_000, 2.0],[ 50_000, 1.0],[300_000, 0.5]] },
      minWidthPx: 1.0,
      visible: false,
      debug: true,
      legend: {
        items: [
          {
            type: 'line',
            label: '流域（那珂川）',
            color: '#ff0000',
            width: 1
          }
        ]
      }
    }
  },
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
    id: 'spinup02olf',
    type: 'geojson-line',
    options: {
      url: 'dat/polyline/spinup_02o.olf.streamtraces.formatSurface.directionForward.seed2000.xy.Mapshaper-Simplify0.05-precision1e-4.json',
      color: '#00ffff',
      width: 1,
      clampToGround: true,
      widthByHeight: { stops: [[  5_000, 2.0],[ 50_000, 1.0],[300_000, 0.5]] },
      minWidthPx: 1.0,
      visible: false,
      debug: true,
      legend: {
        items: [
          {
            type: 'line',
            label: '地表水（地下水流動シミュレーションの結果）（疎水なし）',
            color: '#00ffff',
            width: 1
          }
        ]
      }
    }
  },
  // {
  //   id: 'spinup02pm',
  //   type: 'geojson-line',
  //   options: {
  //     url: 'dat/polyline/spinup_02o.pm.0014.geojson',
  //     color: '#0000ff',
  //     width: 1,
  //     clampToGround: false,
  //     underground: {
  //       enabled: true,
  //       depthFailColor: '#ff2d55',  // 地形に隠れた部分の色（縁取り的に見える）
  //       globeAlpha: 0.35,             // 地形半透明
  //       heightOffset: 0               // 必要なら +/− 数十 m で微調整
  //     },
  //     widthByHeight: { stops: [[  5_000, 2.0],[ 50_000, 1.0],[300_000, 0.5]] },
  //     minWidthPx: 1.0,
  //     visible: false,
  //     debug: true
  //   }
  // },
  {
    id: 'spinup02pm',
    type: 'geojson-line',
    options: {
      // url: 'dat/polyline/spinup_02o.pm.streamtraces.formatSurface.directionForward.seed5000.xy.Mapshaper-Simplify0.05-precision1e-4.json',
      url: 'dat/polyline/spinup_02o.pm.0014.geojson',
      color: '#0000ff',
      width: 1,
      clampToGround: true,
      widthByHeight: { stops: [[  5_000, 2.0],[ 50_000, 1.0],[300_000, 0.5]] },
      minWidthPx: 1.0,
      visible: false,
      debug: true,
      legend: {
        items: [
          {
            type: 'line',
            label: '地下水（地下水流動シミュレーションの結果）（疎水なし）',
            color: '#0000ff',
            width: 1
          }
        ]
      }
    }
  },
  {
    id: 'spinup03olf',
    type: 'geojson-line',
    options: {
      url: 'dat/polyline/spinup_03o.olf.streamtraces.formatSurface.directionForward.seed2000.xy.Mapshaper-Simplify0.05-precision1e-4.json',
      color: '#00ffff',
      width: 1,
      clampToGround: true,
      widthByHeight: { stops: [[  5_000, 2.0],[ 50_000, 1.0],[300_000, 0.5]] },
      minWidthPx: 1.0,
      visible: false,
      debug: true,
      legend: {
        items: [
          {
            type: 'line',
            label: '地表水（地下水流動シミュレーションの結果）（疎水あり）',
            color: '#00ffff',
            width: 1
          }
        ]
      }
    }
  },
  // {
  //   id: 'spinup03pm',
  //   type: 'geojson-line',
  //   options: {
  //     url: 'dat/polyline/spinup_03o.pm.0014.geojson',
  //     color: '#0000ff',
  //     width: 1,
  //     clampToGround: false,
  //     underground: {
  //       enabled: true,
  //       depthFailColor: '#ff2d55',  // 地形に隠れた部分の色（縁取り的に見える）
  //       globeAlpha: 0.35,             // 地形半透明
  //       heightOffset: 0               // 必要なら +/− 数十 m で微調整
  //     },
  //     widthByHeight: { stops: [[  5_000, 2.0],[ 50_000, 1.0],[300_000, 0.5]] },
  //     minWidthPx: 1.0,
  //     visible: false,
  //     debug: true
  //   }
  // },
  {
    id: 'spinup03pm',
    type: 'geojson-line',
    options: {
      // url: 'dat/polyline/spinup_03o.pm.streamtraces.formatSurface.directionForward.seed5000.xy.Mapshaper-Simplify0.05-precision1e-4.json',
      url: 'dat/polyline/spinup_03o.pm.0014.geojson',
      color: '#0000ff',
      width: 1,
      clampToGround: true,
      widthByHeight: { stops: [[  5_000, 2.0],[ 50_000, 1.0],[300_000, 0.5]] },
      minWidthPx: 1.0,
      visible: false,
      debug: true,
      legend: {
        items: [
          {
            type: 'line',
            label: '地下水（地下水流動シミュレーションの結果）（疎水あり）',
            color: '#0000ff',
            width: 1
          }
        ]
      }
    }
  },
  // {
  //   id: 'gsi_std',
  //   type: 'imagery-urltemplate',
  //   options: {
  //     urlTemplate: 'https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png',
  //     credit: '地理院地図 標準地図',
  //     opacity: 1.0,
  //     visible: false
  //   }
  // },
  {
    id: 'jma_nowc',
    type: 'imagery-jmanowc',
    options: {
      mode: 'monthly',
      // localPathTemplate: 'dat/raster/JMA/NOWC/{yyyy}/{mm}/{z}/{x}/{y}.png',
      monthlyPathTemplate: 'dat/raster/JMA/NOWC/{yyyy}/{mm}/{z}/{x}/{y}.png',
      availableMonths: ['2025-09','2025-10','2025-11'],
      supportedLevels: [4, 6, 8, 10],
      snapPolicy: 'floor',
      minLevel: 4,
      maxLevel: 10,
      tileSize: 256,
      credit: 'Monthly cumulative rainfall based on JMA NowCast',
      fadeMs: 300,  // 画像切り替えのフェード時間 （ms）
      // firstTileTimeoutMs: 800,  // 画像切り替え時の最初のタイルを待つ最大時間 (ms)  短くすると切替が機敏、長くするとチラつきにくい
      opacity: 0.3,
      visible: false,
      legend: {
        items: [
          {
            type: 'image',
            src: 'dat/raster/JMA/NOWC/legend_monthly.png',
            label: '月間累積降水量'
          }
        ]
      }
    }
  }
];