// assuming 3x4 implies 3 rows tall and 4 cols wide
const drawFixed = () => console.log("|\\\n| \\\n|__\\");
drawFixed();

// Bonus, assuming M is height and N is width
const drawDynamic = (m, n) => {
    // problem says accept any (positive integer) M X N
    if (!Number.isInteger(m) || !Number.isInteger(n) || m < 1 || n < 1) {
        throw new Error("M and N must be positive integers");
    }
  
    for (let i = 1; i <= m; i++) {
        const gap = Math.max(2, Math.ceil(n * i / m));
        console.log("|" + (i < m ? " " : "_").repeat(gap - 2) + "\\");
    }
};

drawDynamic(4,5);