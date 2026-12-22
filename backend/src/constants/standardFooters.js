const STANDARDIZED_FOOTERS = [
  {
    id: 'footer_1',
    _id: 'footer_1',
    name: 'Footer 1',
    asset: 'https://starpix-media-production.s3.ap-south-1.amazonaws.com/footers/f50c13f2-a856-4cd4-a739-37a1275d1d88.png',
    videoAsset: 'https://starpix-media-production.s3.ap-south-1.amazonaws.com/footers/f50c13f2-a856-4cd4-a739-37a1275d1d88.png',
    thumbnail: 'https://starpix-media-production.s3.ap-south-1.amazonaws.com/footer-thumbnails/9c9c512e-c2e9-43c5-a8db-399127fbdefb.png',
    heightPercent: 100,
    objectFit: 'cover',
    x: 0.5,
    y: 0.5,
    width: 1.0,
    height: 1.0,
    zIndex: 10,
    userPhotoPosition: {
      x: 0.787,
      y: 0.825,
      width: 0.35,
      height: 0.197,
      shape: 'circle',
      zIndex: 25,
    },
    userPhotoShape: 'circle',
    userNamePosition: {
      x: 0.54,
      y: 0.95,
      width: 0.32,
      height: 0.08,
      fontSize: 36,
      fontColor: '#111827',
      fontWeight: '900',
      textAlign: 'center',
      zIndex: 30,
    },
  },
  {
    id: 'footer_2',
    _id: 'footer_2',
    name: 'Footer 2',
    asset: 'https://starpix-media-production.s3.ap-south-1.amazonaws.com/footers/b1d366ef-881f-4c9e-a8ca-bd4bd7cabf2a.png',
    videoAsset: 'https://starpix-media-production.s3.ap-south-1.amazonaws.com/footers/b1d366ef-881f-4c9e-a8ca-bd4bd7cabf2a.png',
    thumbnail: 'https://starpix-media-production.s3.ap-south-1.amazonaws.com/footer-thumbnails/ee2069d7-633e-4d36-9725-284029d03d17.png',
    heightPercent: 100,
    objectFit: 'cover',
    x: 0.5,
    y: 0.5,
    width: 1.0,
    height: 1.0,
    zIndex: 10,
    userPhotoPosition: {
      x: 0.787,
      y: 0.822,
      width: 0.35,
      height: 0.197,
      shape: 'circle',
      zIndex: 25,
    },
    userPhotoShape: 'circle',
    userNamePosition: {
      x: 0.54,
      y: 0.95,
      width: 0.32,
      height: 0.08,
      fontSize: 36,
      fontColor: '#111827',
      fontWeight: '900',
      textAlign: 'center',
      zIndex: 30,
    },
  },
  {
    id: 'footer_3',
    _id: 'footer_3',
    name: 'Footer 3',
    asset: 'https://starpix-media-production.s3.ap-south-1.amazonaws.com/footers/468ce1c5-74f3-447e-bfbf-bfaa0ed7bd22.png',
    videoAsset: 'https://starpix-media-production.s3.ap-south-1.amazonaws.com/footers/468ce1c5-74f3-447e-bfbf-bfaa0ed7bd22.png',
    thumbnail: 'https://starpix-media-production.s3.ap-south-1.amazonaws.com/footer-thumbnails/28917a8d-fab1-488b-9f26-348d5032465f.png',
    heightPercent: 100,
    objectFit: 'cover',
    x: 0.5,
    y: 0.5,
    width: 1.0,
    height: 1.0,
    zIndex: 10,
    userPhotoPosition: {
      x: 0.794,
      y: 0.842,
      width: 0.35,
      height: 0.197,
      shape: 'circle',
      zIndex: 25,
    },
    userPhotoShape: 'circle',
    userNamePosition: {
      x: 0.54,
      y: 0.95,
      width: 0.32,
      height: 0.08,
      fontSize: 36,
      fontColor: '#111827',
      fontWeight: '900',
      textAlign: 'center',
      zIndex: 30,
    },
  },
  {
    id: 'footer_4',
    _id: 'footer_4',
    name: 'Footer 4',
    asset: 'https://starpix-media-production.s3.ap-south-1.amazonaws.com/footers/78b34780-ae11-4cca-8f60-d4a2dcb73a43.png',
    videoAsset: 'https://starpix-media-production.s3.ap-south-1.amazonaws.com/footers/78b34780-ae11-4cca-8f60-d4a2dcb73a43.png',
    thumbnail: 'https://starpix-media-production.s3.ap-south-1.amazonaws.com/footer-thumbnails/b7ec4eef-ad54-4bbe-9e3d-c9c1ac46118d.png',
    heightPercent: 100,
    objectFit: 'cover',
    x: 0.5,
    y: 0.5,
    width: 1.0,
    height: 1.0,
    zIndex: 10,
    userPhotoPosition: {
      x: 0.777,
      y: 0.815,
      width: 0.35,
      height: 0.197,
      shape: 'circle',
      zIndex: 25,
    },
    userPhotoShape: 'circle',
    userNamePosition: {
      x: 0.54,
      y: 0.95,
      width: 0.32,
      height: 0.08,
      fontSize: 36,
      fontColor: '#111827',
      fontWeight: '900',
      textAlign: 'center',
      zIndex: 30,
    },
  },
];

const DEFAULT_CANVAS_LAYERS = [
  {
    id: 'l1',
    type: 'photo',
    x: 0.787,
    y: 0.825,
    width: 0.35,
    height: 0.197,
    shape: 'circle',
    zIndex: 15,
  },
  {
    id: 'l2',
    type: 'text',
    x: 0.54,
    y: 0.95,
    width: 0.32,
    height: 0.08,
    defaultValue: 'User Name',
    fieldName: 'name',
    fontSize: 36,
    fontColor: '#111827',
    fontWeight: '900',
    textAlign: 'center',
    zIndex: 20,
  },
];

const makeFestiveFooter = (id, name, asset, thumbnail, fontColor = '#111827') => ({
  id,
  _id: id,
  name,
  asset,
  videoAsset: asset,
  thumbnail,
  heightPercent: 100,
  objectFit: 'cover',
  x: 0.5,
  y: 0.5,
  width: 1.0,
  height: 1.0,
  zIndex: 10,
  userPhotoPosition: {
    x: 0.787,
    y: 0.825,
    width: 0.35,
    height: 0.197,
    shape: 'circle',
    zIndex: 25,
  },
  userPhotoShape: 'circle',
  userNamePosition: {
    x: 0.54,
    y: 0.945,
    width: 0.32,
    height: 0.08,
    fontSize: 36,
    fontColor,
    fontWeight: '900',
    textAlign: 'center',
    zIndex: 30,
  },
});

const FESTIVE_FOOTER_BY_ID = {
  xmas_footer_1: makeFestiveFooter(
    'xmas_footer_1',
    'Royal Crimson Wave',
    'https://starpix-media-production.s3.ap-south-1.amazonaws.com/footers/xmas_footer_1_v2_b1c49fad.png',
    'https://starpix-media-production.s3.ap-south-1.amazonaws.com/footer-thumbnails/xmas_footer_1_v2_f612b41e.png',
    '#7F1D1D'
  ),
  xmas_footer_2: makeFestiveFooter(
    'xmas_footer_2',
    'Champagne Gold Arch',
    'https://starpix-media-production.s3.ap-south-1.amazonaws.com/footers/xmas_footer_2_v2_8524549a.png',
    'https://starpix-media-production.s3.ap-south-1.amazonaws.com/footer-thumbnails/xmas_footer_2_v2_e0afe25e.png',
    '#451A03'
  ),
  xmas_footer_3: makeFestiveFooter(
    'xmas_footer_3',
    'Candy Ribbon Crest',
    'https://starpix-media-production.s3.ap-south-1.amazonaws.com/footers/xmas_footer_3_v2_ee9f6101.png',
    'https://starpix-media-production.s3.ap-south-1.amazonaws.com/footer-thumbnails/xmas_footer_3_v2_3e535ca0.png',
    '#14532D'
  ),
  xmas_footer_4: makeFestiveFooter(
    'xmas_footer_4',
    'Vintage Lantern Card',
    'https://starpix-media-production.s3.ap-south-1.amazonaws.com/footers/xmas_footer_4_v2_f6feb15d.png',
    'https://starpix-media-production.s3.ap-south-1.amazonaws.com/footer-thumbnails/xmas_footer_4_v2_2ff0fddf.png',
    '#3B1D0A'
  ),
  ny_footer_1: makeFestiveFooter(
    'ny_footer_1',
    'Midnight Fireworks',
    'https://starpix-media-production.s3.ap-south-1.amazonaws.com/footers/ny_footer_1_v2_7008f51d.png',
    'https://starpix-media-production.s3.ap-south-1.amazonaws.com/footer-thumbnails/ny_footer_1_v2_05376123.png',
    '#0F172A'
  ),
  ny_footer_2: makeFestiveFooter(
    'ny_footer_2',
    'Art-Deco Gala',
    'https://starpix-media-production.s3.ap-south-1.amazonaws.com/footers/ny_footer_2_v2_5a13a2e5.png',
    'https://starpix-media-production.s3.ap-south-1.amazonaws.com/footer-thumbnails/ny_footer_2_v2_d1e4ad0e.png',
    '#1C1917'
  ),
};

const CHRISTMAS_FOOTERS = [
  FESTIVE_FOOTER_BY_ID.xmas_footer_1,
  FESTIVE_FOOTER_BY_ID.xmas_footer_2,
  FESTIVE_FOOTER_BY_ID.xmas_footer_3,
  FESTIVE_FOOTER_BY_ID.xmas_footer_4,
];

const NEW_YEAR_FOOTERS = [
  FESTIVE_FOOTER_BY_ID.ny_footer_1,
  FESTIVE_FOOTER_BY_ID.ny_footer_2,
  FESTIVE_FOOTER_BY_ID.xmas_footer_4,
  FESTIVE_FOOTER_BY_ID.xmas_footer_2,
];

const CHRISTMAS_NEW_YEAR_FOOTERS = [
  FESTIVE_FOOTER_BY_ID.xmas_footer_1,
  FESTIVE_FOOTER_BY_ID.xmas_footer_2,
  FESTIVE_FOOTER_BY_ID.ny_footer_1,
  FESTIVE_FOOTER_BY_ID.ny_footer_2,
];

const getDefaultFootersForCategory = (category = null, templateName = '') => {
  const text = `${templateName || ''} ${category?.name || ''} ${category?.slug || ''}`.toLowerCase();
  const isXmas = /christmas|xmas|santa|nativity|walk with jesus/.test(text);
  const isNY = /new year|2027|2026|goodbye 2026/.test(text);
  if (isXmas && isNY) return CHRISTMAS_NEW_YEAR_FOOTERS;
  if (isNY) return NEW_YEAR_FOOTERS;
  if (isXmas) return CHRISTMAS_FOOTERS;
  return STANDARDIZED_FOOTERS;
};

module.exports = {
  STANDARDIZED_FOOTERS,
  CHRISTMAS_FOOTERS,
  NEW_YEAR_FOOTERS,
  CHRISTMAS_NEW_YEAR_FOOTERS,
  getDefaultFootersForCategory,
  DEFAULT_CANVAS_LAYERS,
};
