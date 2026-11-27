export const metalTargets = [
  // The first seven slots also drive the existing level layouts.
  ['gold', 'Lon thiếc vàng · lá xanh', 'Can_Cylinder', 'Can_3DParticle_1x1', '#e9b14d', 'round'],
  ['violet', 'Hộp tím · viền cuốn vàng', 'Can_Square', 'CanSquare_3DParticle_1x1', '#63218b', 'box'],
  ['cone', 'Chóp bạc · dải đỏ', 'Can_Cone', 'Can_Conical3DParticle', '#ff4c42', 'cone'],
  ['pink', 'Hộp hồng · cổ lá', 'JamJar_Pink', 'JamJar_Grapes_3DParticle_1x1', '#df378a', 'round'],
  ['steel', 'Khối thép · sao xanh', 'Box_Square', 'Box_3DParticle_1x1', '#526477', 'box'],
  ['high', 'Lon vàng cao', 'JamJar_Red_2y', 'JamJar_Strawberry_3DParticle_1x2', '#dcac4d', 'round'],
  ['box', 'Hộp sao vàng', 'Box_Square', 'Box_3DParticle_1x1', '#ce841b', 'box'],
  ['beam', 'Thanh sao đỏ trắng', 'Can_Square_2x', 'CanSquare_3DParticle_1x2', '#dc4e46', 'box'],
  ['wave', 'Lon bạc · sóng xanh', 'Can_Cylinder', 'Can_3DParticle_1x1', '#487ce7', 'round'],
  ['diamond', 'Khối thép · mặt thoi', 'Stone_Square', 'Stone_3DParticle_1x1', '#696597', 'box'],
  ['crateX', 'Thùng nẹp chéo', 'Box_Square', 'Box_3DParticle_1x1', '#ba782c', 'box'],
].map(([key,label,base,broken,color,shape]) => ({
  key,label,base,broken,color,shape,
  width:key==='beam'?1.405:.7, depth:.7, height:key==='high'?1.18:.8,
}));
