import { api } from '../api.js';

// Lối tắt (PWA shortcut): mở thẳng bài kế tiếp của một kỹ năng ở cấp độ hiện tại
export default async function go(root, ctx) {
  const [skill] = ctx.params;
  const data = await api.get('/home');
  const s = data.skills.find((x) => x.skill === skill);
  ctx.navigate(s ? `/lesson/${s.skill}/${s.level}/${s.next}` : '/');
}
