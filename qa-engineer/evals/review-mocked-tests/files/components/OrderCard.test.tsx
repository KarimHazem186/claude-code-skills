import { it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { OrderCard } from './OrderCard';

it('renders', () => {
  const { container } = render(<OrderCard order={{ id: 'o1', status: 'pending', total: 12000 }} />);
  expect(container).toMatchSnapshot();
});
