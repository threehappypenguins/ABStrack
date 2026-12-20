import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';

jest.mock('../theme/ThemeMenu', () => ({
  ThemeMenu: () => <button type="button">Theme</button>,
}));

jest.mock('../practitioner-sign-out-button', () => ({
  PractitionerSignOutButton: ({
    redirectTo,
    endSessionOnServer,
  }: {
    redirectTo?: string;
    endSessionOnServer?: boolean;
  }) => (
    <button
      type="button"
      data-redirect-to={redirectTo ?? ''}
      data-end-session-on-server={endSessionOnServer ? 'true' : 'false'}
    >
      Log out
    </button>
  ),
}));

jest.mock('../../lib/user-web-origin', () => ({
  getUserWebLoginUrl: () => 'http://localhost:3000/login',
}));

import {
  PractitionerAccountGateLoading,
  PractitionerProfileErrorBarrier,
  PractitionerUserWrongAccountBarrier,
} from './PractitionerAccountGate';

describe('PractitionerAccountGate', () => {
  it('announces while account access is checked', () => {
    render(<PractitionerAccountGateLoading />);

    expect(screen.getByRole('status')).toHaveTextContent(
      'Checking account access…',
    );
  });

  it('tells a patient they are on the practitioner app and must log out', () => {
    render(<PractitionerUserWrongAccountBarrier appRole="patient" />);

    expect(
      screen.getByRole('heading', { name: /Wrong account for this app/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /You're a patient signed into the practitioner app. You need to log out/i,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Log out' })).toHaveAttribute(
      'data-redirect-to',
      'http://localhost:3000/login',
    );
    expect(screen.getByRole('button', { name: 'Log out' })).toHaveAttribute(
      'data-end-session-on-server',
      'true',
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('names a caretaker in the wrong-account message', () => {
    render(<PractitionerUserWrongAccountBarrier appRole="caretaker" />);

    expect(
      screen.getByText(
        /You're a caretaker signed into the practitioner app. You need to log out/i,
      ),
    ).toBeInTheDocument();
  });

  it('offers log out when the profile cannot be loaded', () => {
    render(<PractitionerProfileErrorBarrier />);

    expect(
      screen.getByRole('heading', { name: /Could not load your profile/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Log out' })).toHaveAttribute(
      'data-redirect-to',
      '',
    );
    expect(screen.getByRole('button', { name: 'Log out' })).toHaveAttribute(
      'data-end-session-on-server',
      'false',
    );
  });
});
