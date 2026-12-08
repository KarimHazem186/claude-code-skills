import * as ImagePicker from 'expo-image-picker';
import { Pressable, Text } from 'react-native';

export default function AddReviewPhoto() {
  async function pick() {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
    if (!res.canceled) console.log('picked', res.assets[0].uri);
  }
  return <Pressable onPress={pick}><Text>أضف صورة للتقييم</Text></Pressable>;
}
