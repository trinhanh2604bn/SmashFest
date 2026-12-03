export const metalTargets = [
  // The first seven slots also drive the existing level layouts.
  ['gold', 'Lon thiếc vàng · lá xanh', 'Can_Cylinder', 'Can_3DParticle_1x1', '#e9b14d', 'round', 'Gold can · green leaves'],
  ['violet', 'Hộp tím · viền cuốn vàng', 'Can_Square', 'CanSquare_3DParticle_1x1', '#63218b', 'box', 'Purple tin · gold rim'],
  ['cone', 'Chóp bạc · dải đỏ', 'Can_Cone', 'Can_Conical3DParticle', '#ff4c42', 'cone', 'Silver cone · red stripe'],
  ['pink', 'Hộp hồng · cổ lá', 'JamJar_Pink', 'JamJar_Grapes_3DParticle_1x1', '#df378a', 'round', 'Pink jar · leafy collar'],
  ['steel', 'Khối thép · sao xanh', 'Box_Square', 'Box_3DParticle_1x1', '#526477', 'box', 'Steel block · blue star'],
  ['high', 'Lon vàng cao', 'JamJar_Red_2y', 'JamJar_Strawberry_3DParticle_1x2', '#dcac4d', 'round', 'Tall gold can'],
  ['box', 'Hộp sao vàng', 'Box_Square', 'Box_3DParticle_1x1', '#ce841b', 'box', 'Gold star box'],
  ['beam', 'Thanh sao đỏ trắng', 'Can_Square_2x', 'CanSquare_3DParticle_1x2', '#dc4e46', 'box', 'Red and white star bar'],
  ['wave', 'Lon bạc · sóng xanh', 'Can_Cylinder', 'Can_3DParticle_1x1', '#487ce7', 'round', 'Silver can · blue waves'],
  ['diamond', 'Khối thép · mặt thoi', 'Stone_Square', 'Stone_3DParticle_1x1', '#696597', 'box', 'Steel block · diamond face'],
  ['crateX', 'Thùng nẹp chéo', 'Box_Square', 'Box_3DParticle_1x1', '#ba782c', 'box', 'Cross-braced crate'],
].map(([key,label,base,broken,color,shape,labelEn]) => ({
  key,label,base,broken,color,shape,labelEn,
  // The archive meshes are unit cubes (the bar is 2 × 1 × 1, the tall jar 1 × 1.8 × 1). Keep those proportions.
  width:key==='beam'?1.405:.7, depth:.7, height:key==='high'?1.27:.7,
}));
