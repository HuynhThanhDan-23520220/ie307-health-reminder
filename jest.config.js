module.exports = {
  preset: 'jest-expo',
  setupFiles: ['<rootDir>/tests/setup-notifications.js'],
  testMatch: ['**/?(*.)+(spec|test).[jt]s?(x)'],
  moduleNameMapper: {
    // Jest chạy CommonJS, còn Metro dùng bản ESM của Lucide trên điện thoại.
    '^lucide-react-native/icons/(.*)$': '<rootDir>/node_modules/lucide-react-native/dist/cjs/icons/$1.js',
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@shared/(.*)$': '<rootDir>/shared/$1',
  },
};
