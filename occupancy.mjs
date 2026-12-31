export function roomOccupancy(total, roomCount) {
  if (!Number.isSafeInteger(total) || !Number.isSafeInteger(roomCount) ||
      roomCount < 1 || roomCount > total) return null;
  const perRoom = Math.floor(total / roomCount);
  const remainder = total % roomCount;
  return Array.from({length: roomCount}, (_, index) => perRoom + (index < remainder ? 1 : 0));
}

function allocationLabel(total, count) {
  if (count === 1) return '성인 ' + total + '명';
  if (count <= 3) return roomOccupancy(total, count).join('명 + ') + '명';
  const perRoom = Math.floor(total / count);
  const extra = total % count;
  if (!extra) return '각 ' + perRoom + '명';
  return (perRoom + 1) + '명씩 ' + extra + '실, ' + perRoom + '명씩 ' + (count - extra) + '실';
}

export function syncRooms(select, total) {
  const previous = Number(select.value) || Number(select.dataset.lastCount) || 1;
  select.dataset.lastCount = String(previous);
  if (!Number.isSafeInteger(total) || total < 1) {
    select.replaceChildren(new Option('출발 인원을 입력하세요', ''));
    select.disabled = true;
    return;
  }
  select.disabled = false;
  const options = Array.from({length: total}, (_, index) => {
    const count = index + 1;
    return new Option('객실 ' + count + '개 · ' + allocationLabel(total, count), String(count));
  });
  select.replaceChildren(...options);
  select.value = String(Math.min(previous, total));
}
