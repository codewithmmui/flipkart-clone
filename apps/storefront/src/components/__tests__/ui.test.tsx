import { act, render, screen } from '@testing-library/react';
import { Breadcrumbs, Countdown, Empty, Pager, Price, Rating } from '../ui';

describe('Price', () => {
  it('shows selling price, struck MRP and discount', () => {
    render(<Price price={41499} mrp={57639} />);
    expect(screen.getByText('₹41,499')).toBeInTheDocument();
    expect(screen.getByText('₹57,639')).toHaveClass('line-through');
    expect(screen.getByText('28% off')).toBeInTheDocument();
  });
  it('hides MRP and discount when there is no discount', () => {
    render(<Price price={999} mrp={999} />);
    expect(screen.getByText('₹999')).toBeInTheDocument();
    expect(screen.queryByText(/% off/)).not.toBeInTheDocument();
  });
});

describe('Rating', () => {
  it('renders the rating badge with colour by score and the count', () => {
    const { container } = render(<Rating value={4.26} count={1234} />);
    expect(screen.getByText(/4\.3/)).toBeInTheDocument();
    // High ratings use the AA-contrast green (#2e7d32) rather than the reference #388E3C.
    expect(container.querySelector('[class*="bg-[#2e7d32]"]')).not.toBeNull();
  });
  it('renders nothing for unrated products', () => {
    const { container } = render(<Rating value={0} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('Breadcrumbs', () => {
  it('links every crumb except the current page', () => {
    render(<Breadcrumbs items={[{ name: 'Home', href: '/' }, { name: 'Mobiles', href: '/c/mobiles' }, { name: 'Galaxy S8' }]} />);
    expect(screen.getByRole('link', { name: 'Mobiles' })).toHaveAttribute('href', '/c/mobiles');
    expect(screen.queryByRole('link', { name: 'Galaxy S8' })).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toBeInTheDocument();
  });
});

describe('Pager', () => {
  it('is hidden for a single page', () => {
    const { container } = render(<Pager page={1} pages={1} href={(p) => `?page=${p}`} />);
    expect(container).toBeEmptyDOMElement();
  });
  it('links pages and marks the current one', () => {
    render(<Pager page={3} pages={12} href={(p) => `?page=${p}`} />);
    expect(screen.getByText('Page 3 of 12')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '4' })).toHaveAttribute('href', '?page=4');
  });
});

describe('Countdown', () => {
  beforeEach(() => jest.useFakeTimers().setSystemTime(new Date('2026-12-14T10:00:00Z')));
  afterEach(() => jest.useRealTimers());
  it('counts down to the end time', () => {
    const { container } = render(<Countdown endsAt="2026-12-14T11:02:03Z" />);
    const digits = () => (container.textContent ?? '').replace(/\D+/g, ':');
    expect(digits()).toMatch(/(^|:)1:02:03/);
    act(() => { jest.advanceTimersByTime(2000); });
    expect(digits()).toMatch(/(^|:)1:02:01/);
  });
});

describe('Empty', () => {
  it('shows title, text and action', () => {
    render(<Empty title="Your cart is empty!" text="Add items to it now." action={<button>Shop now</button>} />);
    expect(screen.getByRole('heading', { name: 'Your cart is empty!' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Shop now' })).toBeInTheDocument();
  });
});
