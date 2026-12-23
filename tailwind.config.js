/** @type {import('tailwindcss').Config} */
module.exports = {
    content: [
        "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
        "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
        "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    ],
    theme: {
        extend: {
            colors: {
                // Neutral greys in place of Tailwind's blue ones, for the black theme
                slate: {
                    100: "#f5f5f5",
                    200: "#e7e7e7",
                    300: "#cfcfcf",
                    400: "#a3a3a3",
                    500: "#808080",
                    600: "#404040",
                    700: "#262626",
                    800: "#171717",
                    900: "#0a0a0a",
                },
            },
            backgroundImage: {
                "gradient-radial": "radial-gradient(var(--tw-gradient-stops))",
                "gradient-conic":
                    "conic-gradient(from 180deg at 50% 50%, var(--tw-gradient-stops))",
            },
        },
    },
    plugins: [],
};
