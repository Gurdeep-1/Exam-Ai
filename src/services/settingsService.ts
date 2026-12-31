import api from './api';

export interface PlatformSettingsData {
  proctor: {
    faceDetection: boolean;
    eyeTracking: boolean;
    tabSwitch: boolean;
    audioMonitoring: boolean;
    copyPaste: boolean;
    autoDisqualify: boolean;
    screenshotBlock: boolean;
  };
  notifications: {
    emailOnFlag: boolean;
    emailOnSubmit: boolean;
    smsAlerts: boolean;
    dashboardPush: boolean;
  };
  delivery?: { email: boolean; sms: boolean };
  institutionName: string;
  institutionLogo?: string;
  defaultPassingMarks: number;
  maxExamDuration: number;
}

export type Branding = Pick<PlatformSettingsData, 'institutionName' | 'institutionLogo'>;

export const settingsService = {
  async getBranding(): Promise<Branding> {
    const { data } = await api.get<{ data: Branding }>('/settings/branding');
    return data.data;
  },

  async getSettings(): Promise<PlatformSettingsData> {
    const { data } = await api.get<{ data: PlatformSettingsData }>('/settings');
    return data.data;
  },

  async updateSettings(payload: Partial<PlatformSettingsData>): Promise<PlatformSettingsData> {
    const { data } = await api.put<{ data: PlatformSettingsData }>('/settings', payload);
    return data.data;
  },
};
