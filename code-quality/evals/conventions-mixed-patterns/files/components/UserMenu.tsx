'use client';
import axios from 'axios';
import { useEffect, useState } from 'react';

const UserMenu = () => {
  const [name, setName] = useState('');
  useEffect(() => {
    axios.get('/api/me').then((res) => setName(res.data.name)).catch((err) => console.log(err));
  }, []);
  return <div>{name}</div>;
};

export default UserMenu;
