import { mount } from 'svelte';

import PostPage from './PostPage.svelte';

const target = document.getElementById('post');
if (target === null) throw new Error('post: missing #post in post.html');
mount(PostPage, { target });
