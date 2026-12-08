import { kebabCase } from 'lodash';

export const toSlug = (title: string) => kebabCase(title);
