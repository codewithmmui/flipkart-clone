import { useUI } from '../store';

describe('UI store', () => {
  beforeEach(() => useUI.setState({ recent: [], compare: [], viewed: [] }));

  it('keeps recent searches unique, newest first', () => {
    const s = useUI.getState();
    s.pushRecent('iphone'); s.pushRecent('shoes'); s.pushRecent('iphone');
    expect(useUI.getState().recent).toEqual(['iphone', 'shoes']);
    useUI.getState().removeRecent('shoes');
    expect(useUI.getState().recent).toEqual(['iphone']);
  });

  it('caps the compare list at 4 items and toggles off', () => {
    for (const id of ['a', 'b', 'c', 'd', 'e']) useUI.getState().toggleCompare({ id, title: id, image: null });
    expect(useUI.getState().compare.map((x) => x.id)).toEqual(['a', 'b', 'c', 'd']);
    useUI.getState().toggleCompare({ id: 'b', title: 'b', image: null });
    expect(useUI.getState().compare.map((x) => x.id)).toEqual(['a', 'c', 'd']);
  });

  it('records recently viewed ids without duplicates, max 12', () => {
    for (let i = 0; i < 15; i++) useUI.getState().pushViewed(`p${i}`);
    useUI.getState().pushViewed('p5');
    const v = useUI.getState().viewed;
    expect(v[0]).toBe('p5'); expect(v.length).toBe(12); expect(new Set(v).size).toBe(12);
  });
});
