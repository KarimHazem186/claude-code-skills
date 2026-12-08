import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { supabase } from '../../lib/supabase';

type Order = { id: string; customer_name: string; address: string; status: 'assigned' | 'on_the_way' | 'delivered' | 'cancelled' };

export default function Orders() {
  const [orders, setOrders] = useState<Order[] | null>(null);

  async function load() {
    const { data } = await supabase
      .from('orders')
      .select('id, customer_name, address, status')
      .in('status', ['assigned', 'on_the_way'])
      .order('created_at');
    if (data) setOrders(data as Order[]);
  }

  useEffect(() => { load(); }, []);

  async function markDelivered(id: string) {
    await supabase.from('orders').update({ status: 'delivered' }).eq('id', id);
    load();
  }

  if (!orders) return <ActivityIndicator style={{ marginTop: 48 }} />;

  return (
    <FlatList
      data={orders}
      keyExtractor={(o) => o.id}
      renderItem={({ item }) => (
        <View style={{ padding: 16, borderBottomWidth: 1, borderColor: '#eee' }}>
          <Text style={{ fontWeight: '600' }}>{item.customer_name}</Text>
          <Text>{item.address}</Text>
          {item.status === 'on_the_way' && (
            <Pressable onPress={() => markDelivered(item.id)}><Text style={{ color: 'green' }}>Mark delivered</Text></Pressable>
          )}
        </View>
      )}
    />
  );
}
