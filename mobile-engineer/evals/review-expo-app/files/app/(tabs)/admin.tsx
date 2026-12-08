import { FlatList, Pressable, Text } from 'react-native';
import { useEffect, useState } from 'react';
import { adminClient, approveSeller } from '../../lib/admin';

export default function AdminTab() {
  const [sellers, setSellers] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => { adminClient.from('sellers').select('id, name').eq('approved', false).then(({ data }) => setSellers(data ?? [])); }, []);
  return (
    <FlatList data={sellers} keyExtractor={(s) => s.id}
      renderItem={({ item }) => <Pressable onPress={() => approveSeller(item.id)}><Text>Approve {item.name}</Text></Pressable>} />
  );
}
