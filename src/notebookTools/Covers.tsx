import React from 'react';
import { Alert, Image, Pressable, View } from 'react-native';
import { Asset } from 'expo-asset';

const covers = {
  Lagoon: require('./covers/Lagoon.jpg'),
  Sunset: require('./covers/Sunset.jpg'),
  Sage: require('./covers/Sage.jpg'),
  Twilight: require('./covers/Twilight.jpg'),
};
export function Covers({ select }: { select: (uri: string) => Promise<void> }) {
  return <View style={{ flexDirection: 'row', gap: 10, marginVertical: 12 }}>
    {Object.entries(covers).map(([name, source]) => <Pressable key={name}
      accessibilityLabel={name + ' cover'} accessibilityRole="button" onPress={() => {
        void Asset.fromModule(source).downloadAsync().then(asset => {
          if (!asset.localUri) throw Error('Missing cover');
          return select(asset.localUri);
        }).catch(() => Alert.alert('Could not set cover'));
      }}><Image source={source} style={{ width: 48, height: 64, borderRadius: 6 }} /></Pressable>)}
  </View>;
}
