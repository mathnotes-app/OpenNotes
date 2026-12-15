import React from 'react';
import { Image } from 'react-native';

export function MathNotesIcon({ size }: { size: number }) {
  return (
    <Image
      accessible={false}
      source={require('../../../assets/mathnotes.png')}
      style={{ width: size, height: size, borderRadius: size * 0.22 }}
    />
  );
}
