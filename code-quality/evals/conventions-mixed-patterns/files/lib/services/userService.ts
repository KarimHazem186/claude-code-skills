import axios from 'axios';

const userService = {
  async getAll() {
    const res = await axios.get('/api/users');
    return res.data;
  },
  async create(data: any) {
    const res = await axios.post('/api/users', data);
    return res.data;
  },
};

export default userService;
