-- City and state of pincodes, as answered by India Post
CREATE TABLE "PincodePlace" (
    "pincode" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PincodePlace_pkey" PRIMARY KEY ("pincode")
);
