export function registerGeoJsonCrsAliases() {
  const names = Cesium.GeoJsonDataSource.crsNames;
  // JGD2011 / JGD2000 を WGS84 と同等に扱う
  names['urn:ogc:def:crs:EPSG::6668'] = names['EPSG:4326']; // JGD2011
  names['EPSG:6668']                  = names['EPSG:4326'];
  names['urn:ogc:def:crs:EPSG::4612'] = names['EPSG:4326']; // JGD2000
  names['EPSG:4612']                  = names['EPSG:4326'];
}