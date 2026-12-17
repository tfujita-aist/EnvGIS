export const state = {
  map: {
    layer: {
      point: {
        spring_water: true,
        sites: false
      },
      line: {
        streams: {
          tochigi: false,
          nakagawa: false
        },
        nakagawa_outline: false,
        spinup02olf: false,
        spinup02pm: false,
        spinup03olf: false,
        spinup03pm: false
      },
      polygon: {
        watershed: {
          tochigi: false,
          nakagawa: false
        },
        admin: {
          tochigi: false
        }
      },
      image: {
        jma: {
          nowc: false
        }
      }
    },
    grid: {
      latlon: false,
      xy: false
    }
  }
};