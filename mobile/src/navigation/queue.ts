export class Queue {
  items: { v: number; cost: number }[] = [];
  push(v: number, cost: number) {
    const item = { v, cost },
      a = this.items;
    let i = a.length;
    a.push(item);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (a[parent].cost <= cost) break;
      a[i] = a[parent];
      i = parent;
    }
    a[i] = item;
  }
  pop() {
    const a = this.items,
      first = a[0],
      last = a.pop()!;
    if (a.length) {
      let i = 0;
      while (2 * i + 1 < a.length) {
        let j = 2 * i + 1;
        if (j + 1 < a.length && a[j + 1].cost < a[j].cost) j++;
        if (a[j].cost >= last.cost) break;
        a[i] = a[j];
        i = j;
      }
      a[i] = last;
    }
    return first;
  }
}
