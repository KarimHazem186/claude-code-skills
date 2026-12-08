import * as Location from 'expo-location';
import { Pressable, Text } from 'react-native';
import { supabase } from '../lib/supabase';

export default function Addresses() {
  async function useMyLocation() {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return;
    const pos = await Location.getCurrentPositionAsync({});
    const { data: { user } } = await supabase.auth.getUser();
    await supabase.from('addresses').insert({ user_id: user!.id, lat: pos.coords.latitude, lng: pos.coords.longitude });
  }
  return <Pressable onPress={useMyLocation}><Text>استخدم موقعي الحالي</Text></Pressable>;
}
