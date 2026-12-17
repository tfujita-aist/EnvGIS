export const state = {
  map: {
    layer: {
      point: true,
      polygon: {
        admin: {
          tochigi: false
        }
      },
      image: {
        gsi: {
          std: false,
          pale: false,
          blank: false,
          seamless: false
        },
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