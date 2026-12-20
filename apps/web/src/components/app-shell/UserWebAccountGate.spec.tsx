import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';

jest.mock('../theme/ThemeMenu', () => ({
  ThemeMenu: () => <button type="button">Theme</button>,
}));

jest.mock('../auth/WebSignOutButton', () => ({
  WebSignOutButton: ({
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

jest.mock('../../lib/practitioner-web-origin', () => ({
  getPractitionerLoginUrl: () => 'http://localhost:3001/login',
}));

import {
  UserWebAccountGateLoading,
  UserWebPractitionerWrongAccountBarrier,
  UserWebProfileErrorBarrier,
} from './UserWebAccountGate';

describe('UserWebAccountGate', () => {
  it('announces while account access is checked', () => {
    render(<UserWebAccountGateLoading />);

    expect(screen.getByRole('status')).toHaveTextContent(
      'Checking account access…',
    );
  });

  it('tells a practitioner they are on the patient web app and must log out', () => {
    render(<UserWebPractitionerWrongAccountBarrier />);

    expect(
      screen.getByRole('heading', { name: /Wrong account for this app/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /You're a practitioner signed into the patient web app. You need to log out/i,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Log out' })).toHaveAttribute(
      'data-redirect-to',
      'http://localhost:3001/login',
    );
    expect(screen.getByRole('button', { name: 'Log out' })).toHaveAttribute(
      'data-end-session-on-server',
      'true',
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('offers log out when the profile cannot be loaded', () => {
    render(<UserWebProfileErrorBarrier />);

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
